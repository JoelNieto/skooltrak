import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { assertValidPlanUpload } from './student-health';

export const HEALTH_STORAGE_UNAVAILABLE = 'El almacenamiento de archivos no está configurado';
const UPLOAD_TTL_SECONDS = 15 * 60;
/** Short on purpose: the plan is opened right away, and the URL is not for sharing. */
const URL_TTL_SECONDS = 5 * 60;

/**
 * Emergency plans in the private object store (PPL-002 FR .11), like the official photos: Cloudflare R2
 * through the S3 API, uploaded and read by presigned URL. They are deliberately not `File` rows, whose
 * sharing could expose them. Without storage settings (local or CI) the calls answer 503.
 */
@Injectable()
export class StudentHealthStorage {
  #client: S3Client | null = null;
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

  /**
   * A presigned PUT under `prefix`. The declared size and the content type are signed, so the storage
   * refuses a body of any other length or type.
   */
  async createUploadUrl(prefix: string, mimeType: string, size: number) {
    const extension = assertValidPlanUpload(mimeType, size);
    if (!this.#client) throw new ServiceUnavailableException(HEALTH_STORAGE_UNAVAILABLE);
    const storageKey = `${prefix}${randomUUID()}.${extension}`;
    const uploadUrl = await getSignedUrl(
      this.#client,
      new PutObjectCommand({ Bucket: this.#bucket, Key: storageKey, ContentType: mimeType, ContentLength: size }),
      { expiresIn: UPLOAD_TTL_SECONDS, signableHeaders: new Set(['content-type', 'content-length']) },
    );
    return { uploadUrl, storageKey };
  }

  /** A short-lived presigned GET; 503 without storage. */
  async url(key: string): Promise<string> {
    if (!this.#client) throw new ServiceUnavailableException(HEALTH_STORAGE_UNAVAILABLE);
    return getSignedUrl(this.#client, new GetObjectCommand({ Bucket: this.#bucket, Key: key }), { expiresIn: URL_TTL_SECONDS });
  }

  /** Best effort: a leftover object costs storage, never correctness. */
  async remove(key: string): Promise<void> {
    if (!this.#client) return;
    try {
      await this.#client.send(new DeleteObjectCommand({ Bucket: this.#bucket, Key: key }));
    } catch (error) {
      console.error(`[StudentHealthStorage] could not delete ${key}`, error);
    }
  }
}
