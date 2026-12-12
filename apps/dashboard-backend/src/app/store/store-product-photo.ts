import { BadRequestException } from '@nestjs/common';
import { StoreProductPhotoStorage } from './store-product-photo-storage';

export const PHOTO_INVALID = 'Sube una foto JPG, PNG o WebP.';
export const PHOTO_TOO_BIG = 'La foto pesa más de 2 MB.';
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

/** What the upload interceptor hands over (multer's file, without its types package). */
export interface UploadedPhoto {
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The type the first bytes show: JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`; null for anything else. */
function sniff(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * STO-001-S15: a JPEG, PNG or WebP by declared type and by first bytes (a renamed file is refused), at most 2 MB.
 * Returns the file extension; throws 400 with the exact message otherwise.
 */
export function checkPhoto(file: UploadedPhoto | undefined): string {
  const ext = file ? PHOTO_TYPES[file.mimetype] : undefined;
  if (!file || !ext || file.size === 0 || !file.buffer || sniff(file.buffer) !== file.mimetype) {
    throw new BadRequestException(PHOTO_INVALID);
  }
  if (file.size > PHOTO_MAX_BYTES) throw new BadRequestException(PHOTO_TOO_BIG);
  return ext;
}

type PhotoFields = { imageUrl: string | null; imageKey?: string | null };

const isWebLink = (url: string | null | undefined): url is string => !!url && /^https?:\/\//i.test(url.trim());

/**
 * The one photo-link rule of every product read: the signed link of `imageKey`; else the legacy `imageUrl` if it
 * is http(s); else null. Returns the product without its key, `imageUrl` meaning "the link to show", plus
 * `hasPhoto` (there is a photo or a link to remove). Without storage, a stored key reads as null.
 */
export async function withPhotoLink<T extends PhotoFields>(
  storage: Pick<StoreProductPhotoStorage, 'url'> | undefined,
  product: T,
): Promise<Omit<T, 'imageKey'> & { imageUrl: string | null; hasPhoto: boolean }> {
  const { imageKey, ...rest } = product;
  let link: string | null = null;
  if (imageKey) link = (await storage?.url(imageKey)) ?? null;
  else if (isWebLink(product.imageUrl)) link = product.imageUrl.trim();
  return { ...rest, imageUrl: link, hasPhoto: !!imageKey || !!product.imageUrl?.trim() };
}
