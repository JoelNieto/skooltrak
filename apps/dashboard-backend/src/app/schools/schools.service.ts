import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { BadRequestException, ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { CreateSchoolInput } from './dto/create-school.input';
import { SchoolLogoUploadInput } from './dto/school-logo-upload.input';
import { UpdateSchoolInput } from './dto/update-school.input';
import { pickFields, requireText } from '@/auth/pick-fields';
import { apiError } from '@/auth/errors';
import { isIssuedKey } from '../issued-upload-key';
import { assertNoQuizAttempts } from '../quizzes/quiz-delete-guard';

/** Rejects anything that isn't an IANA timezone the runtime knows (BR-HOM-001.4). */
export function assertValidTimezone(timezone: string | undefined | null) {
  if (timezone === undefined || timezone === null) return;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new BadRequestException(apiError('common.timezoneInvalid'));
  }
}

/** The file name of a logo upload, under `schools/{id}/` (`createLogoUploadUrl`). */
const LOGO_NAME = /^logo-\d+\.(png|jpg|gif|webp)$/;

/** Link segments a school can't take: `/store/manage` is the Tiendas page (STO-001), beside `/store/:schoolSlug`. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set(['manage']);

/** The columns of a school a request may set; the organization comes from the session. */
const SCHOOL_FIELDS = [
  'slug',
  'name',
  'shortName',
  'logo',
  'address',
  'city',
  'state',
  'zip',
  'country',
  'email',
  'phone',
  'website',
  'primaryColor',
  'secondaryColor',
  'tertiaryColor',
  'currentYear',
  'schoolYearStartMonth',
  'timezone',
] as const;

@Injectable({ scope: Scope.REQUEST })
export class SchoolsService {
  private readonly s3Client: S3Client;
  private readonly r2Bucket: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(REQUEST) private readonly request: Request,
  ) {
    const endpoint = this.config.get<string>('CLOUDFLARE_R2_ENDPOINT');
    const accessKeyId = this.config.get<string>('CLOUDFLARE_R2_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('CLOUDFLARE_R2_SECRET_ACCESS_KEY');
    this.r2Bucket = this.config.get<string>('CLOUDFLARE_R2_BUCKET') || '';

    if (endpoint && accessKeyId && secretAccessKey) {
      this.s3Client = new S3Client({
        region: 'auto',
        endpoint,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true,
      });
    }
  }

  private async ensureUniqueSlug(base: string, excludeSchoolId?: string): Promise<string> {
    const normalized =
      base
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'school';
    let candidate = normalized;
    let n = 0;
    while (true) {
      if (RESERVED_SLUGS.has(candidate)) {
        n += 1;
        candidate = `${normalized}-${n}`;
        continue;
      }
      const existing = await this.prisma.school.findFirst({
        where: {
          slug: candidate,
          ...(excludeSchoolId ? { NOT: { id: excludeSchoolId } } : {}),
        },
        select: { id: true },
      });
      if (!existing) {
        return candidate;
      }
      n += 1;
      candidate = `${normalized}-${n}`;
    }
  }

  async create(createSchoolInput: CreateSchoolInput) {
    const req = this.request;
    const { organizationId } = req.user as { organizationId: string };
    const { slug: inputSlug, ...rest } = pickFields(createSchoolInput, SCHOOL_FIELDS);
    assertValidTimezone(rest.timezone);
    // A logo is uploaded for a school that exists, so a new one starts without it.
    if (rest.logo !== undefined && rest.logo !== '') {
      throw new BadRequestException(apiError('common.fileKeyInvalid'));
    }
    const slug =
      (inputSlug?.trim() && !RESERVED_SLUGS.has(inputSlug.trim().toLowerCase()) ? inputSlug.trim() : '') ||
      (await this.ensureUniqueSlug(rest.shortName || rest.name));

    return this.prisma.school.create({
      data: {
        ...rest,
        organizationId,
        slug,
      },
    });
  }

  findAll() {
    const req = this.request;
    const { organizationId } = req.user as { organizationId: string };
    return this.prisma.school
      .findMany({
        where: { organizationId },
        include: { storeSettings: { select: { status: true } } },
        // Oldest first, so the first school of an organization stays its first (the sidebar picks it).
        orderBy: { createdAt: 'asc' },
      })
      .then((schools) =>
        // STO-001: the store status rides on the school so the sidebar knows whether to show Tienda.
        schools.map(({ storeSettings, ...school }) => ({ ...school, storeStatus: storeSettings?.status ?? 'OFF' })),
      );
  }

  findOne(id: string) {
    return this.prisma.school.findUnique({ where: { id } });
  }

  async update(id: string, updateSchoolInput: UpdateSchoolInput) {
    const { slug, ...data } = pickFields(updateSchoolInput, [...SCHOOL_FIELDS, 'gradeGraceDays']);
    assertValidTimezone(data.timezone);
    // Empty clears the logo.
    if (data.logo !== undefined && data.logo !== '') {
      await this.assertLogoKey(requireText(id, 'id'), data.logo);
    }
    const nextData = { ...data } as Record<string, unknown>;
    if (slug !== undefined && slug !== null) {
      const trimmed = slug.trim();
      nextData.slug = trimmed ? await this.ensureUniqueSlug(trimmed, id) : null;
    }
    return this.prisma.school.update({
      where: { id: requireText(id, 'id') },
      data: nextData,
    });
  }

  async remove(id: string) {
    await assertNoQuizAttempts(this.prisma, 'school', id);
    return this.prisma.school.delete({ where: { id } });
  }

  async createLogoUploadUrl(input: SchoolLogoUploadInput) {
    const req = this.request;
    const { organizationId } = req.user as { organizationId: string };

    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    // Verify school belongs to organization
    const school = await this.prisma.school.findFirst({
      where: { id: requireText(input.schoolId, 'schoolId'), organizationId },
      select: { id: true },
    });

    if (!school) {
      throw new ForbiddenException(apiError('access.schoolNotFound'));
    }

    // Determine file extension from mime type
    const extension = this.getExtensionFromMimeType(input.mimeType);
    const timestamp = Date.now();
    const storageKey = `schools/${input.schoolId}/logo-${timestamp}.${extension}`;

    const command = new PutObjectCommand({
      Bucket: this.r2Bucket,
      Key: storageKey,
      ContentType: input.mimeType,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: 15 * 60, // 15 minutes
    });

    return { uploadUrl, storageKey };
  }

  async createLogoDownloadUrl(schoolId: string) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { logo: true },
    });

    if (!school?.logo) {
      return { downloadUrl: '' };
    }

    const command = new GetObjectCommand({
      Bucket: this.r2Bucket,
      Key: school.logo,
    });

    const downloadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: 60 * 60, // 1 hour
    });

    return { downloadUrl };
  }

  async updateLogo(id: string, logo: string) {
    const key = requireText(logo, 'logo');
    await this.assertLogoKey(id, key);
    return this.prisma.school.update({
      where: { id },
      data: { logo: key },
    });
  }

  /** 400 unless `logo` is the key issued for this school's upload, or the one it already has. */
  private async assertLogoKey(schoolId: string, logo: unknown) {
    if (isIssuedKey(`schools/${schoolId}/`, LOGO_NAME, logo)) return;
    const school = await this.prisma.school.findUnique({ where: { id: schoolId }, select: { logo: true } });
    if (school?.logo !== logo) {
      throw new BadRequestException(apiError('common.fileKeyInvalid'));
    }
  }

  async getLogoUrl(storageKey: string): Promise<string | null> {
    if (!storageKey || !this.s3Client) {
      return null;
    }

    try {
      const command = new GetObjectCommand({
        Bucket: this.r2Bucket,
        Key: storageKey,
      });

      const downloadUrl = await getSignedUrl(this.s3Client, command, {
        expiresIn: 60 * 60, // 1 hour
      });

      return downloadUrl;
    } catch (error) {
      console.error('Error generating logo URL:', error);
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
