jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/course-roster', () => ({ ...jest.requireActual('../courses/course-roster'), syncStudentPlan: jest.fn(async () => undefined) }));
jest.mock('@/auth', () => ({ OnboardingStep: { COMPLETED: 'COMPLETED' }, sendUserInvitation: jest.fn() }));

import { errorText } from '@/auth/errors';
import { ImportService } from './imports.service';

/** An account of another organization is never changed, linked or reused by email. */
const REFUSED = errorText('communication.emailUnavailable');
const EMAIL = 'ana@x.test';

type Kind = 'student' | 'teacher';
type Account = { organizationId: string | null; record: boolean };

const rowData = {
  student: { firstName: 'Ana', fatherName: 'Ruiz', documentId: '8-1-1', birthDate: '2015-05-01', gender: 'F', email: EMAIL },
  teacher: { firstName: 'Ana', fatherName: 'Ruiz', documentId: '8-1-1', birthDate: '1980-05-01', gender: 'F', personalEmail: EMAIL },
};

function setup(kind: Kind, account: Account | null, existing: { id: string; userId: string | null } | null) {
  const person = () => ({
    findFirst: jest.fn(async () => existing),
    findUnique: jest.fn(async () => null),
    findMany: jest.fn(async () => []),
    create: jest.fn(async () => ({ id: 'P-new', classGroupId: null })),
    update: jest.fn(),
  });
  const student = person();
  const teacher = person();
  const tx = {
    $queryRaw: jest.fn(async () => [{ lastValue: 1 }]),
    household: { create: jest.fn(async () => ({ id: 'H1' })) },
    student,
  };
  const prisma = {
    student,
    teacher,
    school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
    user: {
      findUnique: jest.fn(
        async () => account && { id: 'u9', organizationId: account.organizationId, [kind]: account.record ? { id: 'P9' } : null },
      ),
      create: jest.fn(async () => ({ id: 'u-new' })),
      update: jest.fn(),
    },
    account: { create: jest.fn(), update: jest.fn() },
    role: { findFirst: jest.fn(async () => ({ id: 'R1' })) },
    classGroup: { findFirst: jest.fn(async () => null) },
    invitationStatus: { upsert: jest.fn() },
    importJob: {
      create: jest.fn(async () => ({ id: 'J1' })),
      findUnique: jest.fn(async () => ({
        id: 'J1',
        organizationId: 'org-1',
        schoolId: 'SC1',
        entityType: kind.toUpperCase(),
        status: 'DRY_RUN',
        totalRows: 1,
        errorCount: 0,
        errors: [{ rowNumber: 2, action: existing ? 'UPDATE' : 'CREATE', errors: [], data: rowData[kind] }],
      })),
      update: jest.fn(async ({ data }: { data: { errorCount: number } }) => ({ id: 'J1', errorCount: data.errorCount })),
    },
    onboardingAuditLog: { create: jest.fn() },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  return { service: new ImportService(prisma as never), prisma };
}

describe.each(['student', 'teacher'] as const)('%s import on an existing account', (kind) => {
  const refused: [string, Account][] = [
    ['of another organization', { organizationId: 'org-2', record: false }],
    ['of another organization with a record', { organizationId: 'org-2', record: true }],
    ['of the same organization with a record', { organizationId: 'org-1', record: true }],
    ['without an organization with a record', { organizationId: null, record: true }],
  ];

  describe.each([
    ['a new person', null],
    ['an existing person without a login', { id: 'P0', userId: null }],
  ])('for %s', (_, existing) => {
    it.each(refused)('fails the row and writes nothing for one %s', async (__, account) => {
      const { service, prisma } = setup(kind, account, existing);
      const result = await service.commit('J1', 'u-admin', 'org-1');
      expect(result.results).toEqual([expect.objectContaining({ action: 'SKIP', errors: [REFUSED] })]);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.account.create).not.toHaveBeenCalled();
      expect(prisma.account.update).not.toHaveBeenCalled();
      expect(prisma[kind].create).not.toHaveBeenCalled();
      expect(prisma[kind].update).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['without an organization', null],
    ['of the same organization', 'org-1'],
  ])('reuses one %s for a new person', async (_, organizationId) => {
    const { service, prisma } = setup(kind, { organizationId, record: false }, null);
    const result = await service.commit('J1', 'u-admin', 'org-1');
    expect(result.results).toEqual([expect.objectContaining({ action: 'CREATE', errors: [] })]);
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u9' } }));
    expect(prisma[kind].create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: 'u9' }) }));
  });

  it.each([
    ['without an organization', null],
    ['of the same organization', 'org-1'],
  ])('links one %s to an existing person', async (_, organizationId) => {
    const { service, prisma } = setup(kind, { organizationId, record: false }, { id: 'P0', userId: null });
    const result = await service.commit('J1', 'u-admin', 'org-1');
    expect(result.results).toEqual([expect.objectContaining({ action: 'UPDATE', errors: [] })]);
    expect(prisma[kind].update).toHaveBeenCalledWith({ where: { id: 'P0' }, data: { userId: 'u9' } });
  });

  it('gives the same answer when the email is taken between the lookup and the write', async () => {
    const { service, prisma } = setup(kind, null, null);
    prisma.user.create.mockRejectedValueOnce(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
    const result = await service.commit('J1', 'u-admin', 'org-1');
    expect(result.results).toEqual([expect.objectContaining({ action: 'SKIP', errors: [REFUSED] })]);
    expect(prisma.account.create).not.toHaveBeenCalled();
  });

  it('does not look up accounts in the dry-run', async () => {
    const { service, prisma } = setup(kind, { organizationId: 'org-2', record: true }, null);
    const csv = Object.keys(rowData[kind]).join(',') + '\n' + Object.values(rowData[kind]).join(',') + '\n';
    await service.dryRun('org-1', 'SC1', kind.toUpperCase() as never, csv, 'u-admin');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
