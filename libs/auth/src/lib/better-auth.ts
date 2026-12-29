import { PrismaClient } from '@generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { bearer, magicLink, organization } from 'better-auth/plugins';
import { memberInvitationLink } from './email/invitation-links';
import { memberInvitationEmail, RESET_PASSWORD_TTL_S, resetPasswordEmail, verifyEmailEmail } from './email/templates';
import { languageFromHeader } from './errors/accept-language';
import { recipientLanguage } from './language/recipient-language';
import { sendEmail } from './resend.service';

function createOpenApiAuthStub(): ReturnType<typeof betterAuth> {
  return {
    options: {
      trustedOrigins: ['http://localhost:4200', 'http://localhost:4201', 'http://localhost:4400'],
      hooks: {},
    },
    handler: ((_req: unknown, _res: unknown) => undefined) as unknown as ReturnType<
      typeof betterAuth
    >['handler'],
  } as ReturnType<typeof betterAuth>;
}

function createProductionAuth() {
  console.log('[Better Auth] Initializing...');
  console.log(
    '[Better Auth] DATABASE_URL:',
    process.env['DATABASE_URL'] ? 'Set' : 'NOT SET',
  );

  const adapter = new PrismaPg({
    connectionString: process.env['DATABASE_URL']!,
  });
  const prisma = new PrismaClient({ adapter });

  console.log('[Better Auth] Creating betterAuth instance with basePath: /api/auth');

  return betterAuth({
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    basePath: '/api/auth',
    trustedOrigins: [
      'http://localhost:4200',
      'http://localhost:4201',
      'http://localhost:4400', // mobile app in a browser (serve:dev:mobile)
      process.env['APP_URL'] || 'http://localhost:3000',
      ...(process.env['TRUSTED_ORIGINS']
        ? process.env['TRUSTED_ORIGINS'].split(',').map((o) => o.trim())
        : []),
    ],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      // better-auth's default, stated so the reset email's "1 hora" has one source.
      resetPasswordTokenExpiresIn: RESET_PASSWORD_TTL_S,
      password: {
        verify: async ({ password, hash }) => bcrypt.compare(password, hash),
        hash: async (password) => bcrypt.hash(password, 10),
      },
      sendResetPassword: async ({ user, url }, request) => {
        // Never log `url`: it carries the reset token, and anyone who can read the logs
        // could use it to take over the account.
        console.log('[Better Auth] sendResetPassword called');
        try {
          await sendEmail({
            to: user.email,
            ...resetPasswordEmail({
              name: user.name,
              link: url,
              language: await recipientLanguage(prisma, {
                account: { id: user.id },
                page: languageFromHeader(request?.headers.get('accept-language')),
              }),
            }),
          });
          console.log('[Better Auth] Password reset email sent successfully');
        } catch (error) {
          console.error('[Better Auth] Failed to send password reset email:', error);
        }
      },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, url }, request) => {
        console.log('[Better Auth] sendVerificationEmail called');
        try {
          await sendEmail({
            to: user.email,
            ...verifyEmailEmail({
              name: user.name,
              link: url,
              language: await recipientLanguage(prisma, {
                account: { id: user.id },
                page: languageFromHeader(request?.headers.get('accept-language')),
              }),
            }),
          });
          console.log('[Better Auth] Verification email sent successfully');
        } catch (error) {
          console.error('[Better Auth] Failed to send verification email:', error);
        }
      },
    },
    plugins: [
      /**
       * MOB-001 (BR-MOB-001.2): the mobile app has no cookie jar, so it sends the session token
       * as `Authorization: Bearer <token>` and this plugin turns it back into the session cookie.
       * The session (and its active organization) then behaves exactly as on the web. Sign-in
       * returns the token in the body (`token`) and in the `set-auth-token` header.
       * A legacy JWT in the same header doesn't carry a valid signature, so the plugin ignores it
       * and `BetterAuthGuard` falls back to its JWT path for the web app.
       */
      bearer(),
      /**
       * Registered so that a passwordless login can create a *real* better-auth
       * session (row + signed cookie) without hand-rolling cookie crypto.
       *
       * Issuance is NOT done here: user-facing magic links are minted by
       * `AuthTokenService` (hashed at rest, single-use, rate-limited, audited).
       * `AuthService.verifyMagicLink` redeems our own token first and only then
       * drives this plugin's verify endpoint with a short-lived internal token,
       * so `/api/auth/sign-in/magic-link` is intentionally inert.
       */
      magicLink({
        expiresIn: 30,
        disableSignUp: true,
        sendMagicLink: async () => {
          console.warn(
            `[Better Auth] Ignoring built-in magic-link issuance; use POST /v1/auth/magic-link/request instead.`,
          );
        },
      }),
      organization({
        sendInvitationEmail: async (data) => {
          console.log('[Better Auth] sendInvitationEmail called');
          // The invited person's choice, else the inviting organization's default; never the inviter's.
          const language = await recipientLanguage(prisma, {
            account: { email: data.email },
            organizationId: data.organization.id,
          });
          const inviteLink = memberInvitationLink(data.id, language);
          try {
            await sendEmail({
              to: data.email,
              ...memberInvitationEmail({
                inviterName: data.inviter.user.name,
                organizationName: data.organization.name,
                link: inviteLink,
                expiresAt: data.invitation?.expiresAt ? new Date(data.invitation.expiresAt) : null,
                language,
              }),
            });
            console.log('[Better Auth] Invitation email sent successfully');
          } catch (error) {
            console.error('[Better Auth] Failed to send invitation email:', error);
          }
        },
      }),
    ],
  });
}

/**
 * The fully typed production instance, or `null` when only the OpenAPI stub is
 * needed. Kept separate from `auth` because that export is widened to
 * `ReturnType<typeof betterAuth>`, which erases plugin endpoint types.
 */
const productionAuth = process.env['OPENAPI_EXPORT'] === 'true' ? null : createProductionAuth();

/** Cast avoids a union type when OPENAPI_EXPORT is only used by tooling. */
export const auth = (productionAuth ??
  createOpenApiAuthStub()) as ReturnType<typeof betterAuth>;

/**
 * Drive better-auth's own magic-link verify endpoint so it creates the session
 * row and signs the session cookie itself.
 *
 * `token` must reference a verification row created server-side; user-facing
 * magic links are issued and redeemed by `AuthTokenService` instead. Returns the
 * raw `Response` so the caller can forward `set-cookie`.
 */
export async function verifyMagicLinkInternally(token: string): Promise<Response> {
  if (!productionAuth) {
    throw new Error('better-auth no está inicializado');
  }
  // The endpoint declares `requireHeaders`, so an (empty) header set must be
  // supplied even though this call originates server-side.
  return productionAuth.api.magicLinkVerify({
    query: { token },
    headers: new Headers(),
    asResponse: true,
  });
}

export type Session = typeof auth.$Infer.Session;
