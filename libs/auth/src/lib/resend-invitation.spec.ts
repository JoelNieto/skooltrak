import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./better-auth', () => ({ auth: { api: {} } }));
vi.mock('./prisma.service', () => ({ PrismaService: class {} }));
vi.mock('./resend.service', () => ({
  INVITED_ROLE_NAMES: { TEACHER: 'teacher', STUDENT: 'student', STAFF: 'staff' },
  sendEmail: vi.fn(),
  sendUserInvitation: vi.fn(),
}));

import type { AuthUserContext } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthTokenService } from './auth-token.service';
import { PrismaService } from './prisma.service';
import { sendUserInvitation } from './resend.service';

const account = (role: string, extra: object = {}) => ({
  id: 'u-invited',
  email: 'ana@example.com',
  firstName: 'Ana',
  lastName: 'Torres',
  emailVerified: false,
  organizationId: 'org-1' as string | null,
  role: { name: role },
  organization: { name: 'Colegio' },
  teacher: null as object | null,
  student: null as object | null,
  ...extra,
});

const caller = (
  role: string,
  permissions: string[] = [],
  organizationId: string | null = 'org-1',
): AuthUserContext => ({
  userId: 'u-caller',
  role,
  organizationId,
  permissions,
});

const admin = caller('ORG_ADMIN');
const students = caller('OFFICE', ['MANAGE_STUDENTS']);
const teachers = caller('OFFICE', ['MANAGE_TEACHERS']);

function setup(found: ReturnType<typeof account> | null) {
  const prisma = {
    user: { findUnique: vi.fn(async () => found) },
    verification: { deleteMany: vi.fn() },
    invitationStatus: { upsert: vi.fn() },
    onboardingAuditLog: { create: vi.fn() },
  };
  const writes = [prisma.verification.deleteMany, prisma.invitationStatus.upsert, prisma.onboardingAuditLog.create];
  return { prisma, writes, service: new AuthService(prisma as unknown as PrismaService, {} as AuthTokenService) };
}

beforeEach(() => {
  vi.mocked(sendUserInvitation).mockReset();
});

describe('resend invitation: who may manage whom', () => {
  it.each([
    ['an administrator, a student', admin, 'STUDENT'],
    ['an administrator, a teacher', admin, 'TEACHER'],
    ['an administrator, office staff', admin, 'STAFF'],
    ['a student manager, a student', students, 'STUDENT'],
    ['a teacher manager, a teacher', teachers, 'TEACHER'],
  ])('sends for %s and records the caller', async (_label, who, role) => {
    const { service, prisma } = setup(account(role));

    await expect(service.resendUserInvitation('ana@example.com', who)).resolves.toBe(true);
    expect(sendUserInvitation).toHaveBeenCalledTimes(1);
    expect(prisma.onboardingAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'RESEND_INVITATION', actorId: 'u-caller', userId: 'u-invited' }),
    });
  });

  it('records the caller when the email fails', async () => {
    const { service, prisma } = setup(account('STUDENT'));
    vi.mocked(sendUserInvitation).mockRejectedValue(new Error('down'));

    await expect(service.resendUserInvitation('ana@example.com', admin)).rejects.toThrow('down');
    expect(prisma.onboardingAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'INVITATION_EMAIL_FAILED', actorId: 'u-caller' }),
    });
  });

  it.each([
    ['no such account', admin, null],
    ['an account of another organization', admin, account('STUDENT', { organizationId: 'org-2' })],
    [
      'a completed account of another organization',
      admin,
      account('STUDENT', { organizationId: 'org-2', emailVerified: true }),
    ],
    ['an account without organization', admin, account('STUDENT', { organizationId: null })],
    ['a caller without organization', caller('ORG_ADMIN', [], null), account('STUDENT', { organizationId: null })],
    ['no caller', undefined, account('STUDENT')],
    ['a student manager, a teacher', students, account('TEACHER')],
    ['a student manager, office staff', students, account('STAFF')],
    ['a teacher manager, a student', teachers, account('STUDENT')],
    ['a teacher manager, office staff', teachers, account('STAFF')],
    ['a caller without permissions', caller('TEACHER'), account('STUDENT')],
    ['a permission holder, an account of no invited kind', students, account('PARENT')],
    ['a completed account the caller may not manage', students, account('TEACHER', { emailVerified: true })],
  ])('finds no user for %s', async (_label, who, found) => {
    const { service, writes } = setup(found);

    await expect(service.resendUserInvitation('ana@example.com', who)).rejects.toMatchObject({
      status: 404,
      message: 'Usuario no encontrado',
    });
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    expect(sendUserInvitation).not.toHaveBeenCalled();
  });

  it.each([
    ['a completed registration', students, account('STUDENT', { emailVerified: true }), 409],
    ['an account of no invited kind', admin, account('PARENT'), 403],
    ['a teacher with a custom role', teachers, account('COORDINATOR', { teacher: {} }), 403],
  ])('says why to a caller who may manage %s', async (_label, who, found, status) => {
    const { service, writes } = setup(found);

    await expect(service.resendUserInvitation('ana@example.com', who)).rejects.toMatchObject({ status });
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    expect(sendUserInvitation).not.toHaveBeenCalled();
  });
});
