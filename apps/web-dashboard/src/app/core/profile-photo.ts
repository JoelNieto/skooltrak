/** Official photos of students and teachers (PPL-001 FR .7 / .8, BR .5 / .6). */
export type PhotoKind = 'students' | 'teachers';

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PHOTO_ERROR = 'La foto debe ser JPG, PNG o WebP de hasta 5 MB.';

export const photoUrl = (kind: PhotoKind, id: string) => `/api/v1/${kind}/${id}/photo`;

/** The Spanish refusal for a chosen file, or `null` when it may be cropped and uploaded. */
export function photoFileError(file: { type: string; size: number }): string | null {
  const known = (PHOTO_TYPES as readonly string[]).includes(file.type);
  return known && file.size > 0 && file.size <= PHOTO_MAX_BYTES ? null : PHOTO_ERROR;
}

/**
 * The type to declare for a cropped blob: the browser may fall back to PNG when it can't encode the
 * requested format, so the blob's own type wins when it is allowed.
 */
export function croppedPhotoType(blob: { type: string }): (typeof PHOTO_TYPES)[number] {
  return (PHOTO_TYPES as readonly string[]).includes(blob.type) ? (blob.type as (typeof PHOTO_TYPES)[number]) : 'image/png';
}

/** Guardian photo proposals for a child (PPL-001 FR .11): `…/upload-url`, then POST `{ storageKey }`, `…/mine`. */
export const proposalUrl = (studentId: string) => `/api/v1/students/${studentId}/photo-proposals`;
