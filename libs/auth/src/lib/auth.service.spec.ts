import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { AuthTokenService } from './auth-token.service';
import { PrismaService } from './prisma.service';
import { LinkChildInput } from './dto/link-child.input';

// Prevent loading of better-auth / @generated/prisma in the unit test
vi.mock('./better-auth', () => ({ auth: { api: {} } }));
vi.mock('./prisma.service', () => ({ PrismaService: class {} }));
vi.mock('./resend.service', () => ({ sendEmail: vi.fn(), sendUserInvitation: vi.fn() }));

function makePrismaMock(state: {
  student?: any;
  user?: any;
  existingParent?: any | null;
  parentRole?: any | null;
  parentsOfStudent?: { id: string; userId: string | null }[];
  createdParentId?: string;
}) {
  const calls = {
    parentCreate: 0,
    parentUpdate: 0,
    memberUpsert: 0,
    userUpdate: 0,
    studentConnect: 0,
  };
  let lastUserUpdateData: any = undefined;

  const mock: any = {
    calls,
    student: {
      findUnique: vi.fn().mockResolvedValue(state.student ?? null),
      findUniqueOrThrow: vi.fn().mockResolvedValue(state.student ?? null),
    },
    user: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(
        state.user ?? { firstName: 'Ana', lastName: 'Torres', email: 'a@b.com', organizationId: null, roleId: null },
      ),
      // Used by transitionOnboardingStep (current step lookup + persist).
      findUnique: vi.fn().mockResolvedValue({ onboardingStep: null }),
      update: vi.fn().mockResolvedValue({}),
    },
    parent: {
      findFirst: vi
        .fn()
        .mockImplementation((args: any) => {
          const org = args?.where?.organizationId;
          return state.existingParent &&
            (!org || state.existingParent.organizationId === org)
            ? state.existingParent
            : null;
        }),
      create: vi.fn().mockResolvedValue({ id: state.createdParentId ?? 'parent-new' }),
      update: vi.fn().mockResolvedValue({ id: 'parent-x' }),
    },
    role: {
      findFirst: vi.fn().mockResolvedValue(state.parentRole ?? { id: 'role-parent', name: 'PARENT', permissions: [] }),
    },
    member: {
      upsert: vi.fn().mockResolvedValue({}),
    },
    onboardingAuditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn(async (fn: (tx: any) => Promise<void>) => {
      const tx = {
        parent: {
          create: (...a: any[]) => {
            calls.parentCreate++;
            return mock.parent.create(...a);
          },
          update: (...a: any[]) => {
            calls.parentUpdate++;
            if (a[0]?.data?.students?.connect) calls.studentConnect++;
            return mock.parent.update(...a);
          },
        },
        member: {
          upsert: (...a: any[]) => {
            calls.memberUpsert++;
            return mock.member.upsert(...a);
          },
        },
        user: {
          update: (...a: any[]) => {
            calls.userUpdate++;
            lastUserUpdateData = a[0]?.data;
            return Promise.resolve({});
          },
        },
      };
      return fn(tx);
    }),
  };

  Object.defineProperty(mock, 'lastUserUpdateData', {
    get: () => lastUserUpdateData,
  });

  return mock;
}

const validInput: LinkChildInput = {
  enrollmentCode: 'ABC12345',
  firstName: 'Ana',
  fatherName: 'Torres',
  documentId: '8-123-4567',
  phone: '60000000',
  email: 'ana@test.com',
  relationship: 'PARENT',
};

const studentInOrg = (orgId: string, parents: { id: string; userId: string | null }[] = []) => ({
  id: 'student-1',
  enrollmentCode: 'ABC12345',
  schoolId: 'school-1',
  school: { id: 'school-1', name: 'Escuela', organizationId: orgId },
  parents,
});

describe('AuthService.linkChildByCode', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: {} },
        { provide: AuthTokenService, useValue: {} },
      ],
    }).compile();
    service = module.get<AuthService>(AuthService);
  });

  it('throws when the enrollment code is missing', async () => {
    const prisma = makePrismaMock({});
    (service as any).prisma = prisma;
    await expect(service.linkChildByCode('user-1', { enrollmentCode: '  ' } as LinkChildInput)).rejects.toThrow();
  });

  it('throws when no student matches the code', async () => {
    const prisma = makePrismaMock({ student: null });
    (service as any).prisma = prisma;
    await expect(service.linkChildByCode('user-1', validInput)).rejects.toThrow(/inválido/i);
  });

  it('rejects when the student already has 2 linked parents', async () => {
    const prisma = makePrismaMock({
      student: studentInOrg('org-1', [
        { id: 'p1', userId: 'u1' },
        { id: 'p2', userId: 'u2' },
      ]),
    });
    (service as any).prisma = prisma;
    await expect(service.linkChildByCode('user-1', validInput)).rejects.toThrow(/máximo/i);
  });

  it('returns LINKED and does not create when already linked', async () => {
    const prisma = makePrismaMock({
      student: studentInOrg('org-1', [{ id: 'p-existing', userId: 'user-1' }]),
      existingParent: { id: 'p-existing', userId: 'user-1', organizationId: 'org-1' },
    });
    (service as any).prisma = prisma;
    const result = await service.linkChildByCode('user-1', validInput);
    expect(result.status).toBe('LINKED');
    expect(prisma.calls.parentCreate).toBe(0);
  });

  it.each([
    [undefined, 'Estudiante vinculado exitosamente', 'Este estudiante ya está vinculado a tu cuenta'],
    ['en', 'Student linked', 'This student is already linked to your account'],
    ['es', 'Estudiante vinculado exitosamente', 'Este estudiante ya está vinculado a tu cuenta'],
  ])('answers in the language of the request (%s) @BR-LOC-001.11', async (header, linked, already) => {
    const request = { headers: { 'accept-language': header } };
    const link = async (parents: { id: string; userId: string }[], existingParent: object | null) => {
      (service as any).prisma = makePrismaMock({
        student: studentInOrg('org-1', parents),
        existingParent: existingParent as never,
        createdParentId: 'parent-new',
      });
      return service.linkChildByCode('user-1', validInput, { request });
    };

    expect((await link([], null)).message).toBe(linked);
    const again = await link([{ id: 'p-existing', userId: 'user-1' }], {
      id: 'p-existing',
      userId: 'user-1',
      organizationId: 'org-1',
    });
    expect(again.message).toBe(already);
  });

  it('creates a new per-org parent profile and links the student', async () => {
    const prisma = makePrismaMock({
      student: studentInOrg('org-1', []),
      existingParent: null,
      createdParentId: 'parent-new',
    });
    (service as any).prisma = prisma;
    const result = await service.linkChildByCode('user-1', validInput);
    expect(result.status).toBe('LINKED');
    expect(prisma.calls.parentCreate).toBe(1);
    expect(prisma.calls.studentConnect).toBe(1);
    expect(prisma.calls.memberUpsert).toBe(1);
    expect(prisma.calls.userUpdate).toBe(1);
    expect(result.organizationId).toBe('org-1');
  });

  it('creates a second parent profile for a different organization (federated)', async () => {
    const prisma = makePrismaMock({
      student: studentInOrg('org-2', []),
      // User already has a parent profile in org-1, but NOT in org-2
      existingParent: { id: 'p-org1', userId: 'user-1', organizationId: 'org-1' },
      createdParentId: 'parent-org2',
    });
    (service as any).prisma = prisma;
    const result = await service.linkChildByCode('user-1', validInput);
    expect(result.status).toBe('LINKED');
    expect(prisma.calls.parentCreate).toBe(1);
    expect(result.organizationId).toBe('org-2');
  });

  it('assigns the PARENT role to a fresh user with no role', async () => {
    const prisma = makePrismaMock({
      student: studentInOrg('org-1', []),
      existingParent: null,
      user: { firstName: 'Ana', lastName: 'Torres', email: 'a@b.com', organizationId: null, roleId: null },
    });
    (service as any).prisma = prisma;
    await service.linkChildByCode('user-1', validInput);
    expect(prisma.lastUserUpdateData.roleId).toBe('role-parent');
  });

  it('links an existing PARENT without changing their role', async () => {
    const prisma = makePrismaMock({
      student: studentInOrg('org-1', []),
      existingParent: null,
      user: {
        firstName: 'Pat',
        lastName: 'Parent',
        email: 'parent@b.com',
        organizationId: 'org-1',
        roleId: 'role-parent',
        role: { name: 'PARENT' },
      },
    });
    (service as any).prisma = prisma;
    const result = await service.linkChildByCode('user-1', validInput);
    expect(result.status).toBe('LINKED');
    expect(prisma.calls.parentCreate).toBe(1);
  });

  it.each(['ORG_ADMIN', 'TEACHER', 'STUDENT'])(
    'blocks a %s account from linking as a parent',
    async (roleName) => {
      const prisma = makePrismaMock({
        student: studentInOrg('org-1', []),
        existingParent: null,
        user: {
          firstName: 'Staff',
          lastName: 'User',
          email: 'staff@b.com',
          organizationId: 'org-1',
          roleId: `role-${roleName}`,
          role: { name: roleName },
        },
      });
      (service as any).prisma = prisma;
      await expect(service.linkChildByCode('user-1', validInput)).rejects.toThrow(/padre\/tutor/i);
      // No parent profile or link is created for a blocked account.
      expect(prisma.calls.parentCreate).toBe(0);
      expect(prisma.calls.userUpdate).toBe(0);
    },
  );
});

/** PPL-003-S01: approving a teacher's join request creates the teacher with a private record (BR .5). */
describe('AuthService.approveJoinRequest — teacher', () => {
  async function approve(requestedRole: string) {
    const teacherCreate = vi.fn().mockResolvedValue({});
    const tx = {
      joinRequest: { update: vi.fn() },
      role: { findFirst: vi.fn().mockResolvedValue({ id: 'role-t', permissions: [] }) },
      user: { update: vi.fn() },
      member: { upsert: vi.fn() },
      teacher: { findUnique: vi.fn().mockResolvedValue(null), create: teacherCreate },
      notification: { create: vi.fn() },
    };
    const prisma = {
      joinRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'J1',
          status: 'PENDING',
          userId: 'u-new',
          requestedRole,
          documentId: '8-123-4567',
          user: { firstName: 'Nora', lastName: 'Vega' },
          school: { name: 'Escuela', organizationId: 'org-1', organization: {} },
        }),
      },
      user: { findUnique: vi.fn().mockResolvedValue({ id: 'u-admin', organizationId: 'org-1' }), update: vi.fn() },
      onboardingAuditLog: { create: vi.fn() },
      $transaction: vi.fn(async (fn: (t: unknown) => Promise<void>) => fn(tx)),
    };
    const module = await Test.createTestingModule({
      providers: [AuthService, { provide: PrismaService, useValue: prisma }, { provide: AuthTokenService, useValue: {} }],
    }).compile();
    const service = module.get<AuthService>(AuthService);
    vi.spyOn(service as any, 'transitionOnboardingStep').mockResolvedValue(undefined);
    await service.approveJoinRequest('J1', true, 'u-admin');
    return teacherCreate;
  }

  it('keeps the document and birth date in the private record, not on the teacher', async () => {
    const create = await approve('TEACHER');
    const [{ data }] = create.mock.calls[0];
    expect(data).toMatchObject({ firstName: 'Nora', organizationId: 'org-1', userId: 'u-new' });
    expect(data).not.toHaveProperty('documentId');
    expect(data).not.toHaveProperty('birthDate');
    expect(data.private.create).toMatchObject({ documentId: '8-123-4567' });
    expect(data.private.create.birthDate).toBeInstanceOf(Date);
  });

  it('creates no teacher for another role', async () => {
    expect((await approve('STAFF')).mock.calls).toHaveLength(0);
  });
});

/** LOC-001-S06: the join request's notification saves its values; the role stays a key. */
describe('AuthService join request notification', () => {
  it('saves the values and the Spanish text built from them', async () => {
    const create = vi.fn();
    const tx = {
      user: {
        findUnique: vi.fn().mockResolvedValue({ firstName: 'Nora', lastName: 'Vega', email: 'nora@b.com' }),
        findMany: vi.fn().mockResolvedValue([{ id: 'u-admin' }]),
      },
      notification: { create },
    };
    const module = await Test.createTestingModule({
      providers: [AuthService, { provide: PrismaService, useValue: {} }, { provide: AuthTokenService, useValue: {} }],
    }).compile();

    await (module.get<AuthService>(AuthService) as any).notifyOrgAdmins(tx, 'org-1', 'u-new', 'Escuela', 'TEACHER');

    expect(create).toHaveBeenCalledWith({
      data: {
        recipientId: 'u-admin',
        relatedId: 'u-new',
        type: 'JOIN_REQUEST',
        title: 'Nueva solicitud de ingreso',
        message: 'Nora Vega (nora@b.com) solicita unirse a Escuela como Docente.',
        params: { name: 'Nora Vega', email: 'nora@b.com', school: 'Escuela', role: 'TEACHER' },
      },
    });
  });
});

describe('AuthService.requestJoinSchool: the success message', () => {
  const found = (value: unknown) => ({ findUnique: async () => value, findFirst: async () => value });
  const done = async () => ({});

  const join = async (requestedRole: 'STUDENT' | 'TEACHER', header: string | undefined) => {
    const prisma: Record<string, unknown> = {
      user: { ...found({ id: 'user-1' }), update: done },
      school: found({ id: 'school-1', name: 'Escuela', organizationId: 'org-1' }),
      student: { ...found({ id: 'student-1', userId: null }), update: done },
      role: found({ id: 'role-1' }),
      member: { create: done, findMany: async () => [] },
      joinRequest: { create: done },
      notification: { create: done, createMany: done },
      auditLog: { create: done },
    };
    prisma['$transaction'] = async (run: (tx: unknown) => Promise<unknown>) => run(prisma);
    const service = new AuthService(prisma as never, {} as AuthTokenService);
    vi.spyOn(service as never, 'transitionOnboardingStep').mockResolvedValue(undefined as never);
    vi.spyOn(service as never, 'notifyOrgAdmins').mockResolvedValue(undefined as never);
    vi.spyOn(service as never, 'audit').mockResolvedValue(undefined as never);
    return service.requestJoinSchool(
      'user-1',
      { schoolId: 'school-1', requestedRole, documentId: '8-123-4567' },
      { request: { headers: { 'accept-language': header } } },
    );
  };

  it.each([
    [undefined, 'Cuenta vinculada exitosamente'],
    ['es', 'Cuenta vinculada exitosamente'],
    ['en', 'Account linked'],
  ])('a linked student reads it in the language of the request (%s) @FR-LOC-001.9', async (header, message) => {
    expect(await join('STUDENT', header)).toEqual({ status: 'LINKED', message });
  });

  it.each([
    [undefined, 'Solicitud enviada. Esperando aprobación del administrador.'],
    ['es', 'Solicitud enviada. Esperando aprobación del administrador.'],
    ['en', "Request sent. Waiting for the administrator's approval."],
  ])('a teacher reads it in the language of the request (%s) @FR-LOC-001.9', async (header, message) => {
    expect(await join('TEACHER', header)).toEqual({ status: 'PENDING', message });
  });
});
