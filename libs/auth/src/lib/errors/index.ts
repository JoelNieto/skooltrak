/**
 * `@/auth/errors`: what an app needs to throw and validate with translated errors. Kept apart from
 * `@/auth` so that it pulls in neither Prisma nor Better Auth.
 */
export { apiError, errorText, translatedFields } from './api-error';
export type { ErrorParam, ErrorParams } from './api-error';
export type { ErrorKey } from './catalog';
export { createValidationPipe, validationMessage } from './validation';
export { requestLanguage } from './request-language';
export type { LanguageRequest } from './request-language';
