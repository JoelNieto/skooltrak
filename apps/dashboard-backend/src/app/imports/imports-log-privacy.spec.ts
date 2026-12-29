jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/course-roster', () => ({ ...jest.requireActual('../courses/course-roster'), syncStudentPlan: jest.fn(async () => undefined) }));
jest.mock('@/auth', () => ({ OnboardingStep: { COMPLETED: 'COMPLETED' }, sendUserInvitation: jest.fn() }));

import { sendUserInvitation } from '@/auth';
import { Logger } from '@nestjs/common';
import { ImportService } from './imports.service';

/**
 * A failed invitation of an imported row is logged with the record id and the error's message, never the email
 * address of the row or the whole error object.
 */
const EMAIL = 'ana.perez@example.com';
const warn = jest.spyOn(Logger.prototype, 'warn');

beforeEach(() => {
  warn.mockReset().mockImplementation(() => undefined);
  jest.mocked(sendUserInvitation).mockReset().mockRejectedValue(new Error('SMTP timeout'));
});

function importer() {
  const tx = {
    $queryRaw: jest.fn(async () => [{ lastValue: 1 }]),
    household: { create: jest.fn(async () => ({ id: 'H1' })) },
    student: { create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'S1', classGroupId: null, ...data })) },
  };
  const prisma = {
    student: { findFirst: jest.fn(async () => null), findUnique: jest.fn(async () => null), update: jest.fn() },
    teacher: { findFirst: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'T1' })) },
    user: { findUnique: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'U1' })), update: jest.fn() },
    account: { create: jest.fn() },
    role: { findFirst: jest.fn(async () => ({ id: 'R1' })) },
    classGroup: { findFirst: jest.fn(async () => null) },
    invitationStatus: { upsert: jest.fn() },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  return new ImportService(prisma as never) as unknown as {
    commitStudentRow(row: unknown, job: unknown, userId: string): Promise<string>;
    commitTeacherRow(row: unknown, job: unknown, userId: string): Promise<string>;
  };
}

const job = { organizationId: 'org-1', schoolId: 'SC1' };
const row = (data: Record<string, unknown>) => ({ rowNumber: 2, action: 'CREATE', errors: [], data });
const everything = () => warn.mock.calls.map((call) => JSON.stringify(call)).join('\n');

describe('import invitation failures', () => {
  it('names the imported student by id', async () => {
    const service = importer();
    await service.commitStudentRow(
      row({ firstName: 'Ana', fatherName: 'Castillo', documentId: '8-1-1', birthDate: '2015-05-01', gender: 'F', email: EMAIL }),
      job,
      'u-admin',
    );
    expect(warn).toHaveBeenCalledWith('Failed to send invitation for imported student S1: SMTP timeout');
    expect(warn.mock.calls[0]).toHaveLength(1);
    expect(everything()).not.toContain(EMAIL);
  });

  it('names the imported teacher by id', async () => {
    const service = importer();
    await service.commitTeacherRow(
      row({ firstName: 'Luis', fatherName: 'Ruiz', documentId: '8-2-2', birthDate: '1980-01-01', gender: 'M', personalEmail: EMAIL }),
      job,
      'u-admin',
    );
    expect(warn).toHaveBeenCalledWith('Failed to send invitation for imported teacher T1: SMTP timeout');
    expect(warn.mock.calls[0]).toHaveLength(1);
    expect(everything()).not.toContain(EMAIL);
  });
});

describe('import invitations', () => {
  it('@FR-LOC-001.11 leave the organization name and the language to the invitation itself', async () => {
    jest.mocked(sendUserInvitation).mockResolvedValue(undefined as never);
    const service = importer();
    await service.commitStudentRow(
      row({ firstName: 'Ana', fatherName: 'Castillo', documentId: '8-1-1', birthDate: '2015-05-01', gender: 'F', email: EMAIL }),
      job,
      'u-admin',
    );
    await service.commitTeacherRow(
      row({ firstName: 'Luis', fatherName: 'Ruiz', documentId: '8-2-2', birthDate: '1980-01-01', gender: 'M', personalEmail: EMAIL }),
      job,
      'u-admin',
    );
    const calls = jest.mocked(sendUserInvitation).mock.calls;
    expect(calls).toHaveLength(2);
    for (const [input] of calls) {
      // An empty name here would print as one; the importer's language is not the recipient's.
      expect(input).not.toHaveProperty('organizationName');
      expect(input).not.toHaveProperty('pageLanguage');
    }
  });
});
