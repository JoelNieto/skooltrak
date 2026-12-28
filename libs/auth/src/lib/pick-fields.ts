import { BadRequestException } from '@nestjs/common';
import { apiError } from './errors/api-error';
import { isText } from './is-text';

/** A field holds something other than what the column takes: `new BadRequestException(fieldInvalid('x'))`. */
export const fieldInvalid = (field: string) => apiError('common.fieldInvalid', { field });

/**
 * The listed fields of a request body, to build Prisma `data` from: only the fields that are sent are
 * returned, any other key is left out, and an object or a list where a single value belongs is a 400.
 * `dates` names the fields that may hold a `Date` (turned into one by the DTO's transform).
 */
export function pickFields<T extends object, K extends keyof T & string>(
  input: T,
  fields: readonly K[],
  dates: readonly NoInfer<K>[] = [],
): Pick<T, K> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException(apiError('common.bodyInvalid'));
  }
  const picked = {} as Pick<T, K>;
  for (const field of fields) {
    const value = input[field];
    if (value === undefined) continue;
    const scalar = value === null || typeof value !== 'object' || (value instanceof Date && dates.includes(field));
    if (!scalar) throw new BadRequestException(fieldInvalid(field));
    picked[field] = value;
  }
  return picked;
}

/** A value that names a row (an id, a key): a non-empty text, or 400. */
export function requireText(value: unknown, field: string): string {
  if (!isText(value)) throw new BadRequestException(fieldInvalid(field));
  return value;
}

/** A list of ids, without repeats; 400 unless it is a list of non-empty texts. */
export function requireIds(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw new BadRequestException(fieldInvalid(field));
  return [...new Set(value.map((id) => requireText(id, field)))];
}
