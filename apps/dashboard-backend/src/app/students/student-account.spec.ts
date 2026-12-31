jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/course-roster', () => ({ ...jest.requireActual('../courses/course-roster'), syncStudentPlan: jest.fn(async () => undefined) }));
jest.mock('@/auth', () => ({ AuthService: class {}, OnboardingStep: { COMPLETED: 'COMPLETED' }, sendUserInvitation: jest.fn() }));

import { errorText } from '@/auth/errors';
import { StudentsService } from './students.service';

/** An account of another organization is never changed, linked or reused by email. */
const REFUSED = { status: 409, message: errorText('communication.emailUnavailable') };
const INPUT = {
  email: 'ana@x.test',
  firstName: 'Ana',
  fatherName: 'Ruiz',
  documentId: '8-1-1',
  birthDate: '2015-05-01',
  gender: 'FEMALE',
  schoolId: 'SC1',
  classGroupId: 'G1',
  householdId: 'H1',
  emergencyContacts: [{ name: 'Rosa', relationship: 'Tía', phone: '6000-0102' }],
};

function setup(account: { organizationId: string | null; student: object | null } | null) {
  const tx = {
    $queryRaw: jest.fn(async () => [{ lastValue: 1 }]),
    student: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'S1', classGroupId: null, ...data })),
      update: jest.fn(),
    },
    user: { create: jest.fn() },
    account: { create: jest.fn() },
  };
  const prisma = {
    school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
    household: { findFirst: jest.fn(async () => ({ id: 'H1' })), create: jest.fn() },
    classGroup: { findFirst: jest.fn(async () => ({ id: 'G1' })), findUnique: jest.fn(async () => null) },
    role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-student' })) },
    organization: { findUnique: jest.fn(async () => ({ name: 'Org 1' })) },
    user: {
      findUnique: jest.fn(async () => account && { id: 'u9', ...account }),
      create: jest.fn(async () => ({ id: 'u-new' })),
      update: jest.fn(),
    },
    account: { findFirst: jest.fn(async () => null), create: jest.fn(), update: jest.fn() },
    student: {
      ...tx.student,
      findUnique: jest.fn(async () => null),
    },
    studentClassGroupHistory: { updateMany: jest.fn(), create: jest.fn() },
    invitationStatus: { upsert: jest.fn() },
    onboardingAuditLog: { create: jest.fn() },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  const user = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: [] };
  const service = new StudentsService(prisma as never, { requestMagicLink: jest.fn() } as never, { user } as never);
  return { service, prisma, tx };
}

describe('create student on an existing account', () => {
  it.each([
    ['of another organization', { organizationId: 'org-2', student: null }],
    ['of another organization with a student record', { organizationId: 'org-2', student: { id: 'S9' } }],
    ['of the same organization with a student record', { organizationId: 'org-1', student: { id: 'S9' } }],
    ['without an organization with a student record', { organizationId: null, student: { id: 'S9' } }],
  ])('refuses one %s before any write', async (_, account) => {
    const { service, prisma } = setup(account);
    await expect(service.create(INPUT as never)).rejects.toMatchObject(REFUSED);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.account.create).not.toHaveBeenCalled();
    expect(prisma.account.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['without an organization', null],
    ['of the same organization', 'org-1'],
  ])('creates the student on one %s without a student record', async (_, organizationId) => {
    const { service, prisma, tx } = setup({ organizationId, student: null });
    await service.create(INPUT as never);
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u9' } }));
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(tx.student.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: 'u9' }) }));
  });
});

describe('student login for an email with an account', () => {
  it.each([['org-1'], ['org-2'], [null]])('refuses one of organization %s before any write', async (organizationId) => {
    const { service, prisma, tx } = setup({ organizationId, student: null });
    Object.assign(prisma.student, {
      findUnique: jest.fn(async () => ({ organizationId: 'org-1' })),
      findUniqueOrThrow: jest.fn(async () => ({ id: 'S1', userId: null, organizationId: 'org-1', classGroupId: null })),
    });
    await expect(service.attachUser('S1', { email: 'ana@x.test' })).rejects.toMatchObject(REFUSED);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.student.update).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
