import { BearerSessionResolver } from './auth.guard';
import { auth } from './better-auth';

/**
 * Looks a bearer session token up through Better Auth (MOB-001, BR-MOB-001.2). Only the
 * `Authorization` header is forwarded: the `bearer` plugin converts it into the session cookie
 * internally, and a cookie the caller may also hold plays no part.
 */
export const betterAuthBearerSessionResolver: BearerSessionResolver = {
  async resolve(authorization: string) {
    const result = await auth.api.getSession({ headers: new Headers({ authorization }) });
    if (!result?.user) {
      return null;
    }
    const session = result.session as { activeOrganizationId?: string | null };
    return { userId: result.user.id, activeOrganizationId: session.activeOrganizationId ?? null };
  },
};
