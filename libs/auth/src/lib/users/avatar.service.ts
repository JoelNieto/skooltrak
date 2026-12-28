import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, ForbiddenException, Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthUserContext } from '../auth.guard';
import { PrismaService } from '../prisma.service';
import { apiError, errorText } from '../errors/api-error';

export const AVATAR_PREFIX = 'avatars/';
export const AVATAR_IMAGE_INVALID = errorText('users.imageInvalid');
export const AVATAR_DENIED = errorText('users.avatarDenied');

/** Official photos of students and teachers (PPL-001 BR .5 / .6). */
export const PROFILE_PHOTO_PREFIX = 'profile-photos/';
export const PHOTO_INVALID = errorText('users.photoInvalid');
export const PHOTO_KEY_INVALID = errorText('users.photoKeyInvalid');
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const PHOTO_EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Decides which students' official photos a caller may see (PPL-001 BR .7, .8). The dashboard backend
 * provides it (it owns the student-profile rows and the image consent); without a provider no
 * student photo is served (consent is unknown, so initials).
 */
export const STUDENT_PHOTO_ACCESS = Symbol('STUDENT_PHOTO_ACCESS');
export interface StudentPhotoAccess {
  /** The ids, among `studentIds`, whose official photo the caller may see: a profile row plus the consent rule. */
  visiblePhotoStudentIds(caller: AuthUserContext, studentIds: string[]): Promise<Set<string>>;
}

function isSysadmin(caller: AuthUserContext | undefined): boolean {
  return caller?.role?.toUpperCase() === 'SYSADMIN';
}

@Injectable()
export class AvatarService {
  private readonly s3Client: S3Client | null;
  private readonly avatarsBucket: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() @Inject(STUDENT_PHOTO_ACCESS) private readonly studentAccess?: StudentPhotoAccess,
  ) {
    const endpoint = this.config.get<string>('CLOUDFLARE_R2_ENDPOINT');
    const accessKeyId = this.config.get<string>('CLOUDFLARE_R2_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('CLOUDFLARE_R2_SECRET_ACCESS_KEY');
    this.avatarsBucket = this.config.get<string>('CLOUDFLARE_R2_BUCKET') || '';

    if (endpoint && accessKeyId && secretAccessKey) {
      this.s3Client = new S3Client({
        region: 'auto',
        endpoint,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true,
      });
    } else {
      this.s3Client = null;
    }
  }

  /** Only the user themselves, or a SYSADMIN, may change a user's photo. */
  assertCanWrite(caller: AuthUserContext | undefined, userId: string): void {
    if (!caller?.userId) throw new ForbiddenException(apiError('users.avatarDenied'));
    if (caller.userId !== userId && !isSysadmin(caller)) throw new ForbiddenException(apiError('users.avatarDenied'));
  }

  /** The user themselves, users of the caller's organization, or any user for a SYSADMIN may be read. */
  async assertCanRead(caller: AuthUserContext | undefined, userId: string): Promise<void> {
    if (!caller?.userId) throw new ForbiddenException(apiError('users.avatarDenied'));
    if (caller.userId === userId || isSysadmin(caller)) return;
    if (!caller.organizationId) throw new ForbiddenException(apiError('users.avatarDenied'));
    const target = await this.prisma.user.findUnique({ where: { id: userId }, select: { organizationId: true } });
    if (!target || target.organizationId !== caller.organizationId) throw new ForbiddenException(apiError('users.avatarDenied'));
  }

  /**
   * A stored `image` may be empty (cleared), an http(s) URL, the user's current value, or a key under
   * the prefix that `createAvatarUploadUrl` issues for that same user.
   */
  async assertValidImage(userId: string, image: string | null | undefined): Promise<void> {
    if (image === undefined || image === null || image === '') return;
    if (typeof image !== 'string') throw new BadRequestException(apiError('users.imageInvalid'));
    if (/^https?:\/\//i.test(image)) {
      try {
        new URL(image);
        return;
      } catch {
        throw new BadRequestException(apiError('users.imageInvalid'));
      }
    }
    const ownPrefix = `${AVATAR_PREFIX}${userId}/`;
    if (image.startsWith(ownPrefix) && !image.slice(ownPrefix.length).includes('/') && !image.includes('..')) return;
    const current = await this.prisma.user.findUnique({ where: { id: userId }, select: { image: true } });
    if (current?.image === image) return;
    throw new BadRequestException(apiError('users.imageInvalid'));
  }

  async createAvatarUploadUrl(userId: string, mimeType: string) {
    if (!this.s3Client) {
      throw new Error('Avatar storage is not configured.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!user) {
      throw new Error('User not found.');
    }

    const extension = this.getExtensionFromMimeType(mimeType);
    const timestamp = Date.now();
    const storageKey = `avatars/${userId}/${timestamp}.${extension}`;

    const command = new PutObjectCommand({
      Bucket: this.avatarsBucket,
      Key: storageKey,
      ContentType: mimeType,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: 15 * 60,
    });

    return { uploadUrl, storageKey };
  }

  /** The avatar download URL of one user, resolved like `getAvatarUrls` (the caller was checked by `assertCanRead`). */
  async createAvatarDownloadUrl(caller: AuthUserContext | undefined, userId: string) {
    const urls = await this.getAvatarUrls(caller, [userId]);
    return { downloadUrl: urls[userId] ?? '' };
  }

  async getAvatarUrl(storageKey: string): Promise<string | null> {
    if (!storageKey || !this.s3Client || !storageKey.startsWith(AVATAR_PREFIX) || storageKey.includes('..')) {
      return null;
    }

    try {
      const command = new GetObjectCommand({
        Bucket: this.avatarsBucket,
        Key: storageKey,
      });

      return await getSignedUrl(this.s3Client, command, {
        expiresIn: 60 * 60,
      });
    } catch (error) {
      console.error('Error generating avatar URL:', error);
      return null;
    }
  }

  async updateAvatar(userId: string, image: string) {
    await this.assertValidImage(userId, image);
    return this.prisma.user.update({
      where: { id: userId },
      data: { image },
      select: { id: true, image: true },
    });
  }

  /**
   * Resolves avatar URLs, silently skipping users the caller may not read. In order (PPL-001 FR .9, BR .7):
   * a student user shows the student's official photo when the caller holds a student-profile row for
   * them, else nothing (initials), and their own `image` only to themself; a teacher shows the official
   * photo if set, else their `image`; any other adult shows their `image`.
   */
  async getAvatarUrls(caller: AuthUserContext | undefined, userIds: string[]): Promise<Record<string, string | null>> {
    const ids = Array.from(new Set(userIds.filter(Boolean)));
    if (!ids.length || !caller?.userId) {
      return {};
    }

    const users = await this.prisma.user.findMany({
      where: {
        id: { in: ids },
        ...(isSysadmin(caller)
          ? {}
          : {
              OR: [
                { id: caller.userId },
                ...(caller.organizationId ? [{ organizationId: caller.organizationId }] : []),
              ],
            }),
      },
      select: { id: true, image: true },
    });
    const readable = users.map((u) => u.id);
    const [students, teachers] = await Promise.all([
      this.prisma.student.findMany({
        where: { userId: { in: readable } },
        select: { id: true, userId: true, photoKey: true },
      }),
      this.prisma.teacher.findMany({
        where: { userId: { in: readable } },
        select: { userId: true, photoKey: true },
      }),
    ]);
    const studentByUser = new Map(students.map((s) => [s.userId as string, s]));
    const teacherPhoto = new Map(teachers.map((t) => [t.userId as string, t.photoKey]));
    const visible = await this.visibleStudents(caller, students.map((s) => s.id));

    const result: Record<string, string | null> = {};
    await Promise.all(
      users.map(async (user) => {
        const student = studentByUser.get(user.id);
        let source: { photoKey: string } | { image: string } | null;
        if (student) {
          const own = user.id === caller.userId;
          if (student.photoKey && visible.has(student.id)) source = { photoKey: student.photoKey };
          else source = own && user.image ? { image: user.image } : null;
        } else {
          const photoKey = teacherPhoto.get(user.id);
          source = photoKey ? { photoKey } : user.image ? { image: user.image } : null;
        }
        if (!source) result[user.id] = null;
        else if ('photoKey' in source) result[user.id] = await this.getPhotoUrl(source.photoKey);
        else if (source.image.startsWith('http')) result[user.id] = source.image;
        else result[user.id] = await this.getAvatarUrl(source.image);
      }),
    );

    return result;
  }

  private async visibleStudents(caller: AuthUserContext, studentIds: string[]): Promise<Set<string>> {
    if (!studentIds.length) return new Set();
    if (isSysadmin(caller)) return new Set(studentIds);
    return this.studentAccess ? this.studentAccess.visiblePhotoStudentIds(caller, studentIds) : new Set();
  }

  /** 400 unless the photo is JPG, PNG or WebP of at most 5 MB (`size` is the declared byte length). */
  assertValidPhoto(mimeType: string, size: number): string {
    const extension = PHOTO_EXTENSIONS[mimeType];
    if (!extension || !Number.isInteger(size) || size <= 0 || size > PHOTO_MAX_BYTES) {
      throw new BadRequestException(apiError('users.photoInvalid'));
    }
    return extension;
  }

  /**
   * A presigned PUT for an official photo under `prefix` (`profile-photos/students/{id}/`). The
   * declared `size` is validated here and signed as the Content-Length, so the storage refuses a
   * body of any other length; the content type is signed too.
   */
  async createPhotoUploadUrl(prefix: string, mimeType: string, size: number) {
    const extension = this.assertValidPhoto(mimeType, size);
    if (!this.s3Client) {
      throw new Error('Avatar storage is not configured.');
    }
    const storageKey = `${prefix}${Date.now()}.${extension}`;
    const command = new PutObjectCommand({
      Bucket: this.avatarsBucket,
      Key: storageKey,
      ContentType: mimeType,
      ContentLength: size,
    });
    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: 15 * 60,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
    return { uploadUrl, storageKey };
  }

  /** 400 unless `key` is a photo object directly under `prefix` (the one `createPhotoUploadUrl` issues). */
  assertValidPhotoKey(prefix: string, key: string | null | undefined): asserts key is string {
    if (
      typeof key !== 'string' ||
      !key.startsWith(prefix) ||
      key.slice(prefix.length).includes('/') ||
      key.includes('..') ||
      !/\.(jpg|png|webp)$/.test(key)
    ) {
      throw new BadRequestException(apiError('users.photoKeyInvalid'));
    }
  }

  /**
   * Copies a stored photo to a new key under `prefix` (an approved proposal becomes the official
   * photo, PPL-001 BR .9) and returns the new key. Throws when storage is not configured or the copy
   * fails, so the caller can leave the proposal pending.
   */
  async copyPhoto(sourceKey: string, prefix: string): Promise<string> {
    if (!this.s3Client) throw new Error('Avatar storage is not configured.');
    if (!sourceKey.startsWith(PROFILE_PHOTO_PREFIX) || sourceKey.includes('..') || !prefix.startsWith(PROFILE_PHOTO_PREFIX)) {
      throw new BadRequestException(apiError('users.photoKeyInvalid'));
    }
    const extension = sourceKey.slice(sourceKey.lastIndexOf('.') + 1);
    const storageKey = `${prefix}${Date.now()}.${extension}`;
    await this.s3Client.send(
      new CopyObjectCommand({
        Bucket: this.avatarsBucket,
        Key: storageKey,
        CopySource: `${this.avatarsBucket}/${sourceKey.split('/').map(encodeURIComponent).join('/')}`,
      }),
    );
    return storageKey;
  }

  /** Best-effort removal of a replaced or removed official photo from storage; never throws. */
  async deletePhoto(storageKey: string): Promise<void> {
    if (!this.s3Client || !storageKey.startsWith(PROFILE_PHOTO_PREFIX) || storageKey.includes('..')) return;
    try {
      await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.avatarsBucket, Key: storageKey }));
    } catch (error) {
      console.error('Error deleting photo:', error);
    }
  }

  /** A presigned download URL for an official photo key; null if it isn't one or storage isn't configured. */
  async getPhotoUrl(storageKey: string): Promise<string | null> {
    if (!storageKey || !this.s3Client || !storageKey.startsWith(PROFILE_PHOTO_PREFIX) || storageKey.includes('..')) {
      return null;
    }
    try {
      return await getSignedUrl(
        this.s3Client,
        new GetObjectCommand({ Bucket: this.avatarsBucket, Key: storageKey }),
        { expiresIn: 60 * 60 },
      );
    } catch (error) {
      console.error('Error generating photo URL:', error);
      return null;
    }
  }

  private getExtensionFromMimeType(mimeType: string): string {
    const mimeToExt: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/gif': 'gif',
      'image/webp': 'webp',
    };
    return mimeToExt[mimeType] || 'png';
  }
}
