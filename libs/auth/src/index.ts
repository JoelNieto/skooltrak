export * from './lib/auth.guard';
export * from './lib/auth.module';
export { AuthService } from './lib/auth.service';
export {
  AvatarService,
  PHOTO_INVALID,
  PHOTO_MAX_BYTES,
  PROFILE_PHOTO_PREFIX,
  STUDENT_PHOTO_ACCESS,
} from './lib/users/avatar.service';
export type { StudentPhotoAccess } from './lib/users/avatar.service';
export { auth } from './lib/better-auth';
export type { Session as BetterAuthSession } from './lib/better-auth';
export * from './lib/organizations/entities/organization.entity';
export * from './lib/permissions/entities/permission.entity';
export * from './lib/permissions/permissions.constants';
export { sendEmail, sendGradePublishedEmail, sendUserInvitation } from './lib/resend.service';
export { OnboardingStep, assertTransition, canTransition } from './lib/onboarding-step';
export { RateLimiter } from './lib/rate-limiter';
export * from './lib/roles/entities/role.entity';
export * from './lib/users/entities/user.entity';
export { escapeHtml } from './lib/email/html';
export { renderEmail } from './lib/email/render-email';
export type { EmailContent, RenderedEmail } from './lib/email/render-email';
export {
  accountDeletedEmail,
  accountDeletionRequestedEmail,
  confirmationReminderEmail,
  storeOrderCancelledEmail,
  storeOrderReadyEmail,
  storeTicketsEmail,
  storeTicketsVoidedEmail,
  storeReopenedEmail,
} from './lib/email/templates';
export { LANGUAGES, resolveLanguage } from './lib/language/language';
export type { Language } from './lib/language/language';
export { recipientLanguage } from './lib/language/recipient-language';
export type { Recipient } from './lib/language/recipient-language';
export { ApiExceptionFilter, SpanishApiExceptionFilter } from './lib/errors/api-exception.filter';
