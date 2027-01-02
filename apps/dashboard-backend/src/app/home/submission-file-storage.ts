import { apiError, errorText } from '@/auth/errors';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const STORAGE_UNAVAILABLE = errorText('courses.storageUnavailable');
/** BR-MOB-003.11: the guardian's link to the child's file is short-lived. */
const URL_TTL_SECONDS = 15 * 60;

/**
 * MOB-003-S08: download links to a student's submitted file, made only after the caller's access
 * was checked (`ParentCoursesService.submissionFile`). Private object store (Cloudflare R2 through
 * the S3 API), as the submissions module; without storage settings (local or CI) it answers 503.
 */
@Injectable()
export class SubmissionFileStorage {
  readonly #client: S3Client | null = null;
  readonly #bucket: string | undefined;

  constructor(config: ConfigService) {
    const endpoint = config.get<string>('CLOUDFLARE_R2_ENDPOINT');
    const accessKeyId = config.get<string>('CLOUDFLARE_R2_ACCESS_KEY_ID');
    const secretAccessKey = config.get<string>('CLOUDFLARE_R2_SECRET_ACCESS_KEY');
    this.#bucket = config.get<string>('CLOUDFLARE_R2_BUCKET');
    if (endpoint && accessKeyId && secretAccessKey && this.#bucket) {
      this.#client = new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true });
    }
  }

  async downloadUrl(storageKey: string, fileName: string): Promise<string> {
    if (!this.#client) throw new ServiceUnavailableException(apiError('courses.storageUnavailable'));
    const safeName = fileName.replace(/["\r\n]/g, '');
    return getSignedUrl(
      this.#client,
      new GetObjectCommand({ Bucket: this.#bucket, Key: storageKey, ResponseContentDisposition: `attachment; filename="${safeName}"` }),
      { expiresIn: URL_TTL_SECONDS },
    );
  }
}
