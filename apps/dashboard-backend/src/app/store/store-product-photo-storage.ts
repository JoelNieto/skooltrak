import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { dirname, resolve, sep } from 'node:path';

export const PHOTO_STORAGE_UNAVAILABLE = 'El almacenamiento de fotos no está configurado.';
/** Every product photo lives under this prefix; the file-driver route serves nothing else. */
export const PHOTO_KEY_PREFIX = 'store-products/';
/** Where the file driver's links point (the API's global prefix is `api`). */
export const PHOTO_FILE_ROUTE = '/api/v1/store/product-photos/';
const URL_TTL_SECONDS = 3600;

/**
 * STO-001-S15: store product photos in the private object store, like course covers: Cloudflare R2 through the
 * S3 API, served by presigned URL (valid 1 hour). `STORAGE_DRIVER=file` + `STORAGE_FILE_PATH` (e2e) writes the
 * objects under that folder instead, and links are signed like presigned ones (`exp` + `sig`, 1 hour) and point to the route that serves them. Without either,
 * uploads answer 503 and photos have no link.
 */
@Injectable()
export class StoreProductPhotoStorage {
  #client: S3Client | null = null;
  readonly #bucket: string | undefined;
  readonly #folder: string | null;
  readonly #secret: string;

  constructor(config: ConfigService) {
    const folder = config.get<string>('STORAGE_FILE_PATH');
    this.#folder = config.get<string>('STORAGE_DRIVER') === 'file' && folder ? resolve(folder) : null;
    this.#secret =
      config.get<string>('STORAGE_FILE_SECRET') ||
      config.get<string>('BETTER_AUTH_SECRET') ||
      randomBytes(32).toString('hex');
    const endpoint = config.get<string>('CLOUDFLARE_R2_ENDPOINT');
    const accessKeyId = config.get<string>('CLOUDFLARE_R2_ACCESS_KEY_ID');
    const secretAccessKey = config.get<string>('CLOUDFLARE_R2_SECRET_ACCESS_KEY');
    this.#bucket = config.get<string>('CLOUDFLARE_R2_BUCKET');
    // The file driver wins: e2e must never reach a real bucket, even with R2 keys in `.env`.
    if (!this.#folder && endpoint && accessKeyId && secretAccessKey && this.#bucket) {
      this.#client = new S3Client({
        region: 'auto',
        endpoint,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true,
      });
    }
  }

  /** True when the file driver is on (the serve route only answers then). */
  get isFileDriver(): boolean {
    return this.#folder !== null;
  }

  get isConfigured(): boolean {
    return this.#folder !== null || this.#client !== null;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.#folder) {
      const path = this.pathOf(key);
      if (!path) throw new ServiceUnavailableException(PHOTO_STORAGE_UNAVAILABLE);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body);
      return;
    }
    if (!this.#client) throw new ServiceUnavailableException(PHOTO_STORAGE_UNAVAILABLE);
    await this.#client.send(
      new PutObjectCommand({ Bucket: this.#bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  /** Best effort: a leftover object costs storage, never correctness. */
  async remove(key: string): Promise<void> {
    try {
      if (this.#folder) {
        const path = this.pathOf(key);
        if (path) await rm(path, { force: true });
        return;
      }
      if (!this.#client) return;
      await this.#client.send(new DeleteObjectCommand({ Bucket: this.#bucket, Key: key }));
    } catch (error) {
      console.error(`[StoreProductPhotoStorage] could not delete ${key}`, error);
    }
  }

  /** A presigned URL (R2) or the served path (file driver) for the photo; null without a key or storage. */
  async url(key: string | null | undefined): Promise<string | null> {
    if (!key) return null;
    if (this.#folder) {
      const exp = Math.floor(Date.now() / 1000) + URL_TTL_SECONDS;
      return `${PHOTO_FILE_ROUTE}${key}?exp=${exp}&sig=${this.sign(key, exp)}`;
    }
    if (!this.#client) return null;
    return getSignedUrl(this.#client, new GetObjectCommand({ Bucket: this.#bucket, Key: key }), {
      expiresIn: URL_TTL_SECONDS,
    });
  }

  /** File driver only: true when `sig` signs this key and `exp` (unix seconds) and `exp` has not passed. */
  verify(key: string, exp: string | undefined, sig: string | undefined): boolean {
    if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Math.floor(Date.now() / 1000)) return false;
    const given = Buffer.from(sig, 'utf8');
    const expected = Buffer.from(this.sign(key, Number(exp)), 'utf8');
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  private sign(key: string, exp: number): string {
    return createHmac('sha256', this.#secret).update(`${key}:${exp}`).digest('hex');
  }

  /** File driver only: the bytes of a stored photo, or null when the key is refused or the file is missing. */
  async read(key: string): Promise<Buffer | null> {
    const path = this.#folder ? this.pathOf(key) : null;
    if (!path) return null;
    try {
      return await readFile(path);
    } catch {
      return null;
    }
  }

  /** The file behind a key, or null for a key outside `store-products/`, with `..`, or leaving the folder. */
  private pathOf(key: string): string | null {
    if (!this.#folder || !key.startsWith(PHOTO_KEY_PREFIX) || key.split(/[\\/]/).includes('..') || key.includes('\0')) {
      return null;
    }
    const path = resolve(this.#folder, key);
    return path.startsWith(this.#folder + sep) ? path : null;
  }
}
