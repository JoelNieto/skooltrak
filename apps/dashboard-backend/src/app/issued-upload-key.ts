/**
 * An upload is saved in two steps: the API issues a `storageKey` with its presigned URL, and the
 * client posts that key back. A posted key is saved only when it is the one issued for that upload:
 * the exact prefix of the record, followed by one file name in the shape the builder writes.
 */

/** `{ISO time with `:` and `.` as `-`}-{safe name}`, as the course file and hand-in builders write it. */
export const TIMESTAMPED_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-zA-Z0-9._-]*$/;

/** True when `key` is `prefix` followed by a single segment matching `name`. */
export function isIssuedKey(prefix: string, name: RegExp, key: unknown): key is string {
  if (typeof key !== 'string' || !key.startsWith(prefix)) return false;
  const rest = key.slice(prefix.length);
  return !rest.includes('..') && name.test(rest);
}

/** The key of a new upload under `prefix`; the file name keeps only letters, digits, `.`, `_` and `-`. */
export function timestampedKey(prefix: string, fileName: string): string {
  const safeName = fileName
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/\.{2,}/g, '.');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `${prefix}${timestamp}-${safeName}`;
}
