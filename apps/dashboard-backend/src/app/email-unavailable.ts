import { apiError } from '@/auth/errors';
import { ConflictException } from '@nestjs/common';

/** The one answer for every email that can't be used for a new person, whatever the reason. */
export const emailUnavailable = () => new ConflictException(apiError('communication.emailUnavailable'));

/** An account with no organization belongs to none; any other organization's is never changed, linked or reused. */
export const isOfAnotherOrganization = (account: { organizationId: string | null }, organizationId: string) =>
  !!account.organizationId && account.organizationId !== organizationId;

/**
 * For the `catch` of a `user.create`: a unique violation there is the email (the only unique column
 * the write sets), taken since it was checked. Any other error is thrown as it is.
 */
export function rethrowEmailTaken(error: unknown): never {
  if ((error as { code?: string } | null)?.code === 'P2002') throw emailUnavailable();
  throw error;
}
