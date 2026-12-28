import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { AuthTokenService } from './auth-token.service';
import { sendUserInvitation } from './resend.service';

// Prevent loading of better-auth / @generated/prisma in the unit test
vi.mock('./better-auth', () => ({ auth: { api: {} } }));
vi.mock('./prisma.service', () => ({ PrismaService: class {} }));
vi.mock('./resend.service', () => ({
  INVITED_ROLE_NAMES: { STUDENT: 'student', TEACHER: 'teacher', STAFF: 'staff' },
  sendEmail: vi.fn(),
  sendMagicLinkEmail: vi.fn(),
  sendUserInvitation: vi.fn(),
}));

const invited = {
  id: 'u-1',
  email: 'pending@example.com',
  firstName: 'Ana',
  lastName: 'Torres',
  emailVerified: false,
  organizationId: 'org-1',
  role: { name: 'TEACHER' },
  organization: { name: 'School' },
  teacher: { firstName: 'Ana', fatherName: 'Torres' },
  student: null,
};

describe('signed-out invitation routes', () => {
  const users: Record<string, unknown> = {
    'pending@example.com': invited,
    'active@example.com': { ...invited, emailVerified: true },
    'other@example.com': { ...invited, role: { name: 'PARENT' } },
  };
  const prisma = {
    user: { findUnique: vi.fn(async ({ where }) => users[where.email] ?? null) },
    invitationStatus: { upsert: vi.fn() },
    verification: { deleteMany: vi.fn() },
    onboardingAuditLog: { create: vi.fn() },
  };
  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService(prisma as never, new AuthTokenService(prisma as never));
  });

  const WITHOUT_INVITATION = ['active@example.com', 'other@example.com', 'nobody@example.com'];

  it('says only that there is a pending invitation', async () => {
    expect(await service.checkPendingInvitation(' Pending@Example.com ')).toStrictEqual({ hasPendingInvitation: true });
  });

  it.each(WITHOUT_INVITATION)('says only that there is none for %s', async (email) => {
    expect(await service.checkPendingInvitation(email)).toStrictEqual({ hasPendingInvitation: false });
  });

  it('replaces the pending token, emails the invitation and answers without the link', async () => {
    expect(await service.createInvitationAccessLink('pending@example.com')).toStrictEqual({ sent: true });

    expect(prisma.verification.deleteMany).toHaveBeenCalledWith({ where: { identifier: 'pending@example.com' } });
    expect(sendUserInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'pending@example.com', role: 'teacher', name: 'Ana Torres' }),
    );
  });

  it.each(WITHOUT_INVITATION)('gives the same answer and sends nothing for %s', async (email) => {
    expect(await service.createInvitationAccessLink(email)).toStrictEqual({ sent: true });

    expect(sendUserInvitation).not.toHaveBeenCalled();
    expect(prisma.verification.deleteMany).not.toHaveBeenCalled();
  });

  it('records a failed email and reports the failure', async () => {
    vi.mocked(sendUserInvitation).mockRejectedValueOnce(new Error('mail is down'));

    await expect(service.createInvitationAccessLink('pending@example.com')).rejects.toThrow('mail is down');

    expect(prisma.invitationStatus.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { status: 'FAILED', detail: 'mail is down' } }),
    );
    expect(prisma.onboardingAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'INVITATION_EMAIL_FAILED' }) }),
    );
  });

  it.each(['pending@example.com', 'nobody@example.com'])(
    'limits requests per email and IP before any lookup (%s)',
    async (email) => {
      for (let i = 0; i < 10; i++) {
        expect(await service.createInvitationAccessLink(email, { ip: '1.1.1.1' })).toStrictEqual({ sent: true });
      }
      vi.clearAllMocks();

      expect(await service.createInvitationAccessLink(email.toUpperCase(), { ip: '1.1.1.1' })).toStrictEqual({
        sent: false,
      });
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
      expect(sendUserInvitation).not.toHaveBeenCalled();
      expect(await service.createInvitationAccessLink(email, { ip: '2.2.2.2' })).toStrictEqual({ sent: true });
    },
  );
});
