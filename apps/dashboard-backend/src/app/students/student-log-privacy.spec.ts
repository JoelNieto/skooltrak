// Serve the auth guards/decorators from source (the `@/auth` barrel loads better-auth's ESM build)
// and stub every heavy collaborator of the students module.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  AuthService: class {},
  OnboardingStep: {},
  sendUserInvitation: jest.fn(),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {}, PaginatedResponseDto: class {} }));
jest.mock('@/shared', () => ({ TransformDateToNoon: () => () => undefined }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {} }));
jest.mock('bcrypt', () => ({ hashSync: () => 'hash' }));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));
jest.mock('./student-summary.service', () => ({ StudentSummaryService: class {} }));
jest.mock('../courses/course-roster', () => ({
  ...jest.requireActual('../courses/course-roster'),
  syncStudentPlan: jest.fn(async () => undefined),
}));

import { sendUserInvitation } from '@/auth';
import { Logger } from '@nestjs/common';
import { StudentsService } from './students.service';

/**
 * Application logs never carry an email address or a raw error object: they name the record by id and give only the
 * error's code or message (Prisma errors echo the input values).
 */

const EMAIL = 'ana.perez@example.com';

const COMPLETE = {
  organizationId: 'ignored',
  schoolId: 'SC1',
  classGroupId: 'G1',
  firstName: 'Ana',
  fatherName: 'Pérez',
  documentId: '8-123-4567',
  birthDate: new Date('2015-05-01T12:00:00Z'),
  gender: 'FEMALE',
  householdId: 'H1',
  email: EMAIL,
  emergencyContacts: [{ name: 'Tía Rosa', relationship: 'Tía', phone: '6000-0102' }],
};

function fakePrisma(options: { createFails?: Error } = {}) {
  const plan = { name: '3° Primaria', shortName: '3P', degree: { name: 'Primaria', shortName: 'PRI' } };
  const tx = {
    $queryRaw: jest.fn(async () => [{ lastValue: 1 }]),
    household: { create: jest.fn(async () => ({ id: 'H-new' })) },
    student: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (options.createFails) throw options.createFails;
        return { id: 's1', classGroup: null, user: null, parents: [], ...data };
      }),
    },
  };
  const prisma = {
    ...tx,
    student: { ...tx.student, findUnique: jest.fn(async () => null) },
    school: { findFirst: jest.fn(async () => ({ id: 'SC1' })) },
    household: { findFirst: jest.fn(async () => ({ id: 'H1' })), create: tx.household.create },
    classGroup: {
      findFirst: jest.fn(async () => ({ id: 'G1' })),
      findUnique: jest.fn(async () => ({ schoolId: 'SC1', organizationId: 'org-1', studyPlan: plan })),
    },
    role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-student' })) },
    organization: { findUnique: jest.fn(async () => ({ name: 'Colegio' })) },
    user: { findUnique: jest.fn(async () => null), create: jest.fn(async () => ({ id: 'u-new' })), update: jest.fn() },
    account: { create: jest.fn() },
    invitationStatus: { upsert: jest.fn() },
    onboardingAuditLog: { create: jest.fn() },
    studentClassGroupHistory: { updateMany: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  };
  return prisma;
}

function build(prisma: unknown, requestMagicLink = jest.fn()) {
  const user = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: [] };
  return new StudentsService(prisma as never, { requestMagicLink } as never, { user } as never);
}

const spies = {
  log: jest.spyOn(Logger.prototype, 'log'),
  error: jest.spyOn(Logger.prototype, 'error'),
  warn: jest.spyOn(Logger.prototype, 'warn'),
};

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockReset().mockImplementation(() => undefined);
  jest.mocked(sendUserInvitation).mockReset();
});

/** Everything the logger received, flattened, errors included. */
function logged(): string {
  return Object.values(spies)
    .flatMap((spy) => spy.mock.calls)
    .map((call) => call.map((arg) => (arg instanceof Error ? `${arg.name} ${arg.message}` : JSON.stringify(arg))).join(' '))
    .join('\n');
}

describe('StudentsService logs', () => {
  it('names the student, not the email, when the welcome invitation is sent', async () => {
    jest.mocked(sendUserInvitation).mockResolvedValue(undefined as never);
    await build(fakePrisma()).create(COMPLETE as never);
    expect(spies.log).toHaveBeenCalledWith('Welcome invitation sent to student s1');
    expect(logged()).not.toContain(EMAIL);
  });

  it('names the student and gives only the error message when the welcome invitation fails, and still creates the student', async () => {
    jest.mocked(sendUserInvitation).mockRejectedValue(new Error('SMTP timeout'));
    const created = await build(fakePrisma()).create(COMPLETE as never);
    expect(created).toMatchObject({ id: 's1' });
    expect(spies.error).toHaveBeenCalledWith('Failed to send welcome invitation to student s1: SMTP timeout');
    expect(spies.error.mock.calls[0]).toHaveLength(1);
    expect(logged()).not.toContain(EMAIL);
  });

  it('logs the code of a Prisma error on create, never its message or meta, which echo the input', async () => {
    const error = Object.assign(new Error(`Unique constraint failed on the fields: (email = ${EMAIL}, documentId = 8-123-4567)`), {
      code: 'P2002',
      meta: { target: ['email'], data: { email: EMAIL } },
    });
    await expect(build(fakePrisma({ createFails: error })).create(COMPLETE as never)).rejects.toBe(error);
    expect(spies.error).toHaveBeenCalledWith('Prisma error creating student: P2002');
    expect(spies.error.mock.calls[0]).toHaveLength(1);
    expect(logged()).not.toContain(EMAIL);
    expect(logged()).not.toContain('8-123-4567');
  });

  it('logs only the class of a Prisma validation error, whose message echoes the input', async () => {
    const error = new Error(`Invalid \`prisma.student.create()\` invocation: email: "${EMAIL}"`);
    error.name = 'PrismaClientValidationError';
    await expect(build(fakePrisma({ createFails: error })).create(COMPLETE as never)).rejects.toBe(error);
    expect(spies.error).toHaveBeenCalledWith('Prisma error creating student: PrismaClientValidationError');
    expect(logged()).not.toContain(EMAIL);
  });

  it('names the student when the magic link of an attached account fails to send', async () => {
    const attachTx = {
      user: { create: jest.fn(async () => ({ id: 'u-new' })) },
      account: { create: jest.fn() },
      student: { update: jest.fn(async () => ({ id: 's1' })) },
    };
    const prisma = {
      ...fakePrisma(),
      $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(attachTx)),
      student: {
        findUnique: jest.fn(async () => ({ organizationId: 'org-1' })),
        findUniqueOrThrow: jest.fn(async () => ({ id: 's1', userId: null, firstName: 'Ana', fatherName: 'Pérez', organizationId: 'org-1', classGroupId: 'G1' })),
        update: jest.fn(async () => ({ id: 's1' })),
      },
    };
    const requestMagicLink = jest.fn().mockRejectedValue(new Error('rate limited'));
    await build(prisma, requestMagicLink).attachUser('s1', { email: EMAIL.toUpperCase() });
    expect(requestMagicLink).toHaveBeenCalledWith(EMAIL);
    expect(spies.warn).toHaveBeenCalledWith('Failed to send magic link to attached student s1: rate limited');
    expect(logged().toLowerCase()).not.toContain(EMAIL);
  });
});
