jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/course-roster', () => ({ ...jest.requireActual('../courses/course-roster'), syncStudentPlan: jest.fn(async () => undefined) }));

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ImportsController } from './imports.controller';
import { IMPORT_DENIED, ImportService } from './imports.service';

/**
 * Imports run in the caller's organization: the dry-run takes it from the session (never the
 * body) and checks the school belongs to it; a job of another organization reads as missing.
 */
function setup() {
  const prisma = {
    school: {
      findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
        where.id === 'SC1' && where.organizationId === 'org-1' ? { id: 'SC1' } : null,
      ),
    },
    student: { findMany: jest.fn(async () => []) },
    teacher: { findMany: jest.fn(async () => []) },
    importJob: {
      findUnique: jest.fn(async () => ({ id: 'J1', organizationId: 'org-1', status: 'DRY_RUN', errors: [] })),
      findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
        where.organizationId === 'org-1' ? { id: 'J1', organizationId: 'org-1' } : null,
      ),
      update: jest.fn(),
    },
  };
  const service = new ImportService(prisma as never);
  return { service, prisma };
}

const req = (organizationId: string | null) => ({ user: { userId: 'u-admin', organizationId } });

describe('imports are scoped to the caller organization', () => {
  it("refuses a school outside the caller's organization before reading anything", async () => {
    const { service, prisma } = setup();
    await expect(service.dryRun('org-2', 'SC1', 'STUDENT' as never, 'a,b\n1,2', 'u-admin')).rejects.toEqual(
      expect.objectContaining({ message: IMPORT_DENIED }),
    );
    expect(prisma.student.findMany).not.toHaveBeenCalled();
  });

  it("uses the session's organization, not the body's", async () => {
    const service = { dryRun: jest.fn(), commit: jest.fn(), getJob: jest.fn() };
    const controller = new ImportsController(service as never);
    await controller.dryRun(req('org-1'), { organizationId: 'org-2', schoolId: 'SC1', entityType: 'STUDENT', csvText: '' });
    expect(service.dryRun).toHaveBeenCalledWith('org-1', 'SC1', 'STUDENT', '', 'u-admin');

    await controller.commit(req('org-1'), 'J1');
    expect(service.commit).toHaveBeenCalledWith('J1', 'u-admin', 'org-1');
  });

  it('refuses a caller without an organization', async () => {
    const controller = new ImportsController({} as never);
    await expect(controller.dryRun(req(null), { schoolId: 'SC1' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.getJob(req(null), 'J1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("reports another organization's job as missing", async () => {
    const { service, prisma } = setup();
    await expect(service.commit('J1', 'u-admin', 'org-2')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getJob('J1', 'org-2')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.importJob.update).not.toHaveBeenCalled();
  });

  it('returns a job of the own organization', async () => {
    const { service } = setup();
    await expect(service.getJob('J1', 'org-1')).resolves.toMatchObject({ id: 'J1' });
  });
});

/** PPL-002-S06 (BR .4): an imported student gets a household of their own from the address column. */
describe('student import — households', () => {
  function importer() {
    const created: Record<string, any>[] = [];
    const households: Record<string, any>[] = [];
    const tx = {
      $queryRaw: jest.fn(async () => [{ lastValue: 1 }]),
      household: {
        create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
          households.push(data);
          return { id: `H${households.length}` };
        }),
      },
      student: {
        create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
          created.push(data);
          return { id: `S${created.length}`, classGroupId: null, ...data };
        }),
      },
    };
    const prisma = {
      student: { findFirst: jest.fn(async () => null), findUnique: jest.fn(async () => null), update: jest.fn() },
      user: { findUnique: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'U1' })) },
      account: { create: jest.fn() },
      role: { findFirst: jest.fn(async () => ({ id: 'R1' })) },
      classGroup: { findFirst: jest.fn(async () => null) },
      invitationStatus: { upsert: jest.fn() },
      $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    const service = new ImportService(prisma as never) as unknown as {
      commitStudentRow(row: unknown, job: unknown, userId: string): Promise<string>;
    };
    return { service, prisma, created, households };
  }
  const job = { organizationId: 'org-1', schoolId: 'SC1' };
  const row = (data: Record<string, unknown>) => ({
    rowNumber: 2,
    action: 'CREATE',
    errors: [],
    data: { firstName: 'Ana', fatherName: 'Castillo', motherName: 'Pérez', documentId: '8-1-1', birthDate: '2015-05-01', gender: 'F', ...data },
  });

  it('creates a household named after the surnames, with the address and phone of the row, in the job organization', async () => {
    const { service, created, households } = importer();
    await service.commitStudentRow(row({ address: ' Calle 1 ', phone: '6000-1111' }), job, 'u-admin');
    expect(households).toEqual([{ organizationId: 'org-1', name: 'Familia Castillo Pérez', address: 'Calle 1', phone: '6000-1111' }]);
    expect(created[0]).toMatchObject({ householdId: 'H1', phone: '6000-1111' });
    expect(created[0]).not.toHaveProperty('address');
  });

  it('gives a student with no address a household with an empty address', async () => {
    const { service, households } = importer();
    await service.commitStudentRow(row({ motherName: '' }), job, 'u-admin');
    expect(households).toEqual([{ organizationId: 'org-1', name: 'Familia Castillo', address: '', phone: '' }]);
  });

  it('gives each imported student a household of their own', async () => {
    const { service, created, households } = importer();
    await service.commitStudentRow(row({ address: 'Calle 1' }), job, 'u-admin');
    await service.commitStudentRow(row({ address: 'Calle 1', documentId: '8-2-2', firstName: 'Luis' }), job, 'u-admin');
    expect(households).toHaveLength(2);
    expect(created.map((s) => s['householdId'])).toEqual(['H1', 'H2']);
  });

  it('does not write the address of a row for a student who already exists', async () => {
    const { service, prisma } = importer();
    prisma.student.findFirst.mockResolvedValueOnce({ id: 'S0', userId: 'U0' } as never);
    await service.commitStudentRow(row({ address: 'Calle 9' }), job, 'u-admin');
    const [{ data }] = prisma.student.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }];
    expect(data).not.toHaveProperty('address');
  });
});

/** PPL-003-S01 (BR .5): an imported teacher's document, birth date, phone and personal email go to the private record. */
describe('teacher import — private record', () => {
  function importer() {
    const prisma = {
      teacher: {
        findFirst: jest.fn(async () => null),
        findMany: jest.fn(async () => [{ private: { documentId: '8-111-2222' } }, { private: null }]),
        create: jest.fn(async () => ({ id: 'T1' })),
        update: jest.fn(async () => ({})),
      },
      student: { findMany: jest.fn(async () => []) },
      school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
      user: { findUnique: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'U1' })), update: jest.fn() },
      account: { create: jest.fn() },
      role: { findFirst: jest.fn(async () => ({ id: 'R1' })) },
      invitationStatus: { upsert: jest.fn() },
      importJob: { create: jest.fn(async () => ({ id: 'J1' })), update: jest.fn() },
    };
    const service = new ImportService(prisma as never) as unknown as {
      commitTeacherRow(row: unknown, job: unknown, userId: string): Promise<string>;
    };
    return { service, prisma, dry: new ImportService(prisma as never) };
  }
  const job = { organizationId: 'org-1', schoolId: 'SC1' };
  const row = (data: Record<string, unknown> = {}) => ({
    rowNumber: 2,
    action: 'CREATE',
    errors: [],
    data: { firstName: 'Tomás', fatherName: 'Rojas', documentId: '8-111-2222', birthDate: '1980-05-20', gender: 'M', phoneNumber: '555-0001', personalEmail: '', ...data },
  });

  it('creates the teacher and the private record in one write; none of the five is a Teacher column', async () => {
    const { service, prisma } = importer();
    await service.commitTeacherRow(row(), job, 'u-admin');
    const [{ data }] = prisma.teacher.create.mock.calls[0] as unknown as [{ data: Record<string, any> }];
    for (const column of ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail']) expect(data).not.toHaveProperty(column);
    expect(data['organizationId']).toBe('org-1');
    expect(data['private']).toEqual({
      create: { documentId: '8-111-2222', birthDate: new Date('1980-05-20'), phoneNumber: '555-0001', personalEmail: '', address: '' },
    });
  });

  it('finds an existing teacher by the document in the private record, in the job organization, and updates phone and email there', async () => {
    const { service, prisma } = importer();
    prisma.teacher.findFirst.mockResolvedValueOnce({ id: 'T0', userId: 'U0' } as never);
    await expect(service.commitTeacherRow(row({ personalEmail: 'a@p.test' }), job, 'u-admin')).resolves.toBe('UPDATE');
    expect(prisma.teacher.findFirst).toHaveBeenCalledWith({ where: { private: { documentId: '8-111-2222' }, organizationId: 'org-1' } });
    const [{ data }] = prisma.teacher.update.mock.calls[0] as unknown as [{ data: Record<string, any> }];
    expect(data).not.toHaveProperty('phoneNumber');
    expect(data).not.toHaveProperty('personalEmail');
    expect(data['private'].upsert.update).toEqual({ phoneNumber: '555-0001', personalEmail: 'a@p.test' });
    expect(prisma.teacher.create).not.toHaveBeenCalled();
  });

  it('checks duplicates in the dry-run against the documents of the private records only', async () => {
    const { prisma, dry } = importer();
    const csv = 'firstName,fatherName,documentId,birthDate,gender\nTomás,Rojas,8-111-2222,1980-05-20,M\n';
    await dry.dryRun('org-1', 'SC1', 'TEACHER' as never, csv, 'u-admin').catch(() => undefined);
    expect(prisma.teacher.findMany).toHaveBeenCalledWith({ where: { organizationId: 'org-1' }, select: { private: { select: { documentId: true } } } });
  });
});
