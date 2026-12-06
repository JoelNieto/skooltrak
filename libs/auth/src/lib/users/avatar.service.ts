import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthUserContext } from '../auth.guard';
import { PrismaService } from '../prisma.service';

export const AVATAR_PREFIX = 'avatars/';
export const AVATAR_IMAGE_INVALID = 'La imagen no es válida';
export const AVATAR_DENIED = 'No tienes acceso a este usuario';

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
    if (!caller?.userId) throw new ForbiddenException(AVATAR_DENIED);
    if (caller.userId !== userId && !isSysadmin(caller)) throw new ForbiddenException(AVATAR_DENIED);
  }

  /** The user themselves, users of the caller's organization, or any user for a SYSADMIN may be read. */
  async assertCanRead(caller: AuthUserContext | undefined, userId: string): Promise<void> {
    if (!caller?.userId) throw new ForbiddenException(AVATAR_DENIED);
    if (caller.userId === userId || isSysadmin(caller)) return;
    if (!caller.organizationId) throw new ForbiddenException(AVATAR_DENIED);
    const target = await this.prisma.user.findUnique({ where: { id: userId }, select: { organizationId: true } });
    if (!target || target.organizationId !== caller.organizationId) throw new ForbiddenException(AVATAR_DENIED);
  }

  /**
   * A stored `image` may be empty (cleared), an http(s) URL, the user's current value, or a key under
   * the prefix that `createAvatarUploadUrl` issues for that same user.
   */
  async assertValidImage(userId: string, image: string | null | undefined): Promise<void> {
    if (image === undefined || image === null || image === '') return;
    if (typeof image !== 'string') throw new BadRequestException(AVATAR_IMAGE_INVALID);
    if (/^https?:\/\//i.test(image)) {
      try {
        new URL(image);
        return;
      } catch {
        throw new BadRequestException(AVATAR_IMAGE_INVALID);
      }
    }
    const ownPrefix = `${AVATAR_PREFIX}${userId}/`;
    if (image.startsWith(ownPrefix) && !image.slice(ownPrefix.length).includes('/') && !image.includes('..')) return;
    const current = await this.prisma.user.findUnique({ where: { id: userId }, select: { image: true } });
    if (current?.image === image) return;
    throw new BadRequestException(AVATAR_IMAGE_INVALID);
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

  async createAvatarDownloadUrl(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { image: true },
    });

    if (!user?.image) {
      return { downloadUrl: '' };
    }

    const downloadUrl = await this.getAvatarUrl(user.image);
    return { downloadUrl };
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

  /** Resolves avatar URLs, silently skipping users the caller may not read. */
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

    const result: Record<string, string | null> = {};
    await Promise.all(
      users.map(async (user) => {
        const image = user.image ?? '';
        if (!image) {
          result[user.id] = null;
          return;
        }
        if (image.startsWith('http')) {
          result[user.id] = image;
          return;
        }
        result[user.id] = await this.getAvatarUrl(image);
      }),
    );

    return result;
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
