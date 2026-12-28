import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { AuthTokenService } from './auth-token.service';
import { OrgOnboardingService } from './org-onboarding/org-onboarding.service';

vi.mock('./better-auth', () => ({ auth: { api: {} } }));
vi.mock('./prisma.service', () => ({ PrismaService: class {} }));
vi.mock('./resend.service', () => ({ sendEmail: vi.fn(), sendUserInvitation: vi.fn() }));

/** A value that is not a non-empty text. */
const NOT_TEXT: [string, unknown][] = [
  ['missing', undefined],
  ['null', null],
  ['empty', ''],
  ['an object', { startsWith: '' }],
  ['an array', ['value']],
  ['a number', 1],
];

/** A database that records every call made to it. */
function recordingPrisma() {
  const calls: string[] = [];
  const prisma: any = new Proxy(
    {},
    {
      get: (_target, model: string) =>
        new Proxy(
          {},
          {
            get: (_t, method: string) => async () => {
              calls.push(`${model}.${method}`);
              return null;
            },
          },
        ),
    },
  );
  return { prisma, calls };
}

describe('lookups by a caller-supplied value', () => {
  let calls: string[];
  let service: AuthService;
  let tokens: AuthTokenService;
  let onboarding: OrgOnboardingService;
  const onSetCookie = vi.fn();

  beforeEach(() => {
    const db = recordingPrisma();
    calls = db.calls;
    tokens = new AuthTokenService(db.prisma);
    service = new AuthService(db.prisma, tokens);
    onboarding = new OrgOnboardingService(db.prisma, service);
  });

  const LOOKUPS: [string, (value: any) => Promise<unknown>, string][] = [
    ['password token', (v) => service.resetPasswordWithToken(v, 'password-1', onSetCookie), 'Token inválido o expirado'],
    ['sign-up token', (v) => service.validateEmailToken(v, 'a@example.com'), 'Enlace de verificación inválido'],
    ['sign-up email', (v) => service.validateEmailToken('token', v), 'Enlace de verificación inválido'],
    [
      'account creation token',
      (v) => service.signUp({ token: v, email: 'a@example.com', firstName: 'A', lastName: 'B', password: 'password-1' }),
      'Enlace de verificación inválido',
    ],
    ['magic link token', (v) => service.verifyMagicLink(v), 'Enlace mágico inválido o expirado'],
    ['child connect token', (v) => service.redeemChildConnectToken(v, 'u-1'), 'Código QR inválido o expirado'],
    ['student id', (v) => service.issueChildConnectToken(v, 'org-1', 'u-1'), 'Estudiante no encontrado'],
    ['enrollment code', (v) => service.linkChildByCode('u-1', { enrollmentCode: v }), 'El código de matrícula es requerido'],
    ['join request id', (v) => service.approveJoinRequest(v, true, 'u-1'), 'Solicitud no encontrada'],
    ['invitation link preview', (v) => onboarding.preview(v), 'Este enlace ya no es válido'],
    [
      'invitation link acceptance',
      (v) => onboarding.accept(v, { firstName: 'A', lastName: 'B', password: 'password-1', acceptTerms: true }),
      'Este enlace ya no es válido',
    ],
  ];

  describe.each(LOOKUPS)('%s', (_name, lookup, message) => {
    it.each(NOT_TEXT)('gets the invalid answer, with no query, when %s', async (_label, value) => {
      await expect(lookup(value)).rejects.toThrow(message);
      expect(calls).toEqual([]);
    });
  });

  it.each(NOT_TEXT)('finds no single-use token when it is %s', async (_label, value) => {
    await expect(tokens.redeem({ type: 'MAGIC_LINK', raw: value as string })).resolves.toBeNull();
    expect(calls).toEqual([]);
  });

  it.each(NOT_TEXT)('does not search for a student when the document is %s', async (_label, value) => {
    const db = recordingPrisma();
    const prisma = new Proxy(db.prisma, {
      get: (target, model: string) => {
        if (model === 'user') return { findUnique: async () => ({ id: 'u-1' }) };
        if (model === 'school') return { findUnique: async () => ({ id: 's-1', organizationId: 'org-1' }) };
        return target[model];
      },
    });
    const join = new AuthService(prisma, new AuthTokenService(prisma));

    await expect(
      join.requestJoinSchool('u-1', { schoolId: 's-1', requestedRole: 'STUDENT', documentId: value as string }),
    ).rejects.toThrow('El documento de identidad es requerido para estudiantes');
    expect(db.calls).not.toContain('student.findFirst');
  });
});
