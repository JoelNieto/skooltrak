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
jest.mock('@generated/prisma', () => ({
  PrismaClient: class {
    options: unknown;
    constructor(options: unknown) {
      this.options = options;
    }
  },
  Prisma: {},
}));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));
jest.mock('./student-summary.service', () => ({ StudentSummaryService: class {} }));

import { Perm, PERMISSIONS_KEY } from '@/auth';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  assertValidPlanKey,
  assertValidPlanUpload,
  healthAlerts,
  healthPlanPrefix,
  importedHealth,
  normalizeHealth,
} from './student-health';
import { StudentHealthController } from './student-health.controller';
import { StudentHealthService } from './student-health.service';
import { HEALTH_STORAGE_UNAVAILABLE, StudentHealthStorage } from './student-health-storage';
import { StudentsService } from './students.service';

/**
 * PPL-002-S04: the structured health record (FR .11, BR .7): who reads and replaces it, who opens the
 * emergency plan, validation, and the atomic replace of the items.
 */

beforeAll(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});

const PREFIX = 'student-health/org-1/ana/';
const PLAN_KEY = `${PREFIX}0b6f.pdf`;

type Item = { id: string; healthId: string; kind: string; name: string; severity: string; showInClassroom: boolean; position: number };
type HealthRow = {
  id: string;
  studentId: string;
  bloodType: string;
  medications: string;
  emergencyPlanKey: string | null;
  emergencyPlanName: string | null;
  emergencyPlanMime: string | null;
};
type State = { health: HealthRow | null; items: Item[] };

const seeded = (): State => ({
  health: {
    id: 'h1',
    studentId: 'ana',
    bloodType: 'O+',
    medications: 'Ibuprofeno',
    emergencyPlanKey: PLAN_KEY,
    emergencyPlanName: 'plan.pdf',
    emergencyPlanMime: 'application/pdf',
  },
  items: [
    { id: 'i1', healthId: 'h1', kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true, position: 0 },
    { id: 'i2', healthId: 'h1', kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false, position: 1 },
  ],
});

/** A tiny store with transactions: a failed callback restores the rows it started from. */
function fakePrisma(initial: State = seeded()) {
  const store = initial;
  const fail = { createMany: false };
  let seq = 0;
  const delegates = (state: State) => ({
    studentHealth: {
      findUnique: jest.fn(async ({ where }: { where: { studentId?: string } }) =>
        state.health && (!where.studentId || where.studentId === state.health.studentId)
          ? { ...state.health, items: state.items.filter((i) => i.healthId === state.health!.id).sort((a, b) => a.position - b.position) }
          : null,
      ),
      findUniqueOrThrow: jest.fn(async () => ({
        ...state.health!,
        items: state.items.filter((i) => i.healthId === state.health!.id).sort((a, b) => a.position - b.position),
      })),
      upsert: jest.fn(async ({ create, update }: { create: Partial<HealthRow>; update: Partial<HealthRow> }) => {
        state.health = state.health
          ? { ...state.health, ...update }
          : ({ id: 'h-new', emergencyPlanKey: null, emergencyPlanName: null, emergencyPlanMime: null, ...create } as HealthRow);
        return { id: state.health.id };
      }),
    },
    studentHealthItem: {
      deleteMany: jest.fn(async ({ where }: { where: { healthId: string } }) => {
        state.items = state.items.filter((i) => i.healthId !== where.healthId);
      }),
      createMany: jest.fn(async ({ data }: { data: Omit<Item, 'id'>[] }) => {
        if (fail.createMany) throw new Error('db down');
        state.items.push(...data.map((d) => ({ ...d, id: `n${++seq}` })));
      }),
    },
  });
  const outside = delegates(store);
  const prisma = {
    student: {
      findUnique: jest.fn(async ({ select }: { select: Record<string, any> }) => ({
        organizationId: 'org-1',
        userId: 'u-ana',
        parents: select.parents ? [{ id: 'p1', userId: 'u-parent' }].filter((p) => p.userId === select.parents.where.userId) : [],
        classGroup: { teacher: { userId: 'u-homeroom' } },
        health: store.health
          ? {
              emergencyPlanKey: store.health.emergencyPlanKey,
              emergencyPlanName: store.health.emergencyPlanName,
              emergencyPlanMime: store.health.emergencyPlanMime,
            }
          : null,
      })),
    },
    courseEnrollment: {
      findMany: jest.fn(async ({ where }: { where: any }) => (where.course.teacher.userId === 'u-teacher' ? [{ courseId: 'C1' }] : [])),
    },
    ...outside,
    profileAccessLog: { createMany: jest.fn(async (_args: unknown) => ({ count: 1 })) },
    $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => {
      const draft: State = { health: store.health && { ...store.health }, items: store.items.map((i) => ({ ...i })) };
      const result = await fn(delegates(draft));
      store.health = draft.health;
      store.items = draft.items;
      return result;
    }),
  };
  return { prisma, store, fail, outside };
}

function fakeStorage() {
  return {
    createUploadUrl: jest.fn(async (prefix: string) => ({ uploadUrl: 'https://r2/put', storageKey: `${prefix}new.pdf` })),
    url: jest.fn(async (key: string) => `https://r2/get?key=${key}`),
    remove: jest.fn(async (_key: string) => undefined),
  };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers: Record<string, Caller> = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  staff: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] },
  nurseStaff: { userId: 'u-nurse', role: 'Enfermería', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH] },
  teacher: { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  nurseTeacher: { userId: 'u-teacher', role: 'Docente + Enfermería', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS, Perm.VIEW_STUDENT_HEALTH] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-9' },
  self: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENT_HEALTH] },
  unrelatedTeacher: { userId: 'u-nobody', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENT_HEALTH] },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2' },
  otherOrgNurse: { userId: 'u-nurse2', role: 'Enfermería', organizationId: 'org-2', permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH] },
};

function build(user: Caller, state?: State) {
  const fake = fakePrisma(state);
  const storage = fakeStorage();
  const request = { user } as never;
  const students = new StudentsService(fake.prisma as never, {} as never, request);
  const service = new StudentHealthService(fake.prisma as never, students, storage as never, request);
  return { service, storage, ...fake };
}

const GOOD = {
  bloodType: 'A+',
  medications: ' Salbutamol ',
  items: [
    { kind: 'ALLERGY', name: ' Penicilina ', severity: 'SEVERA', showInClassroom: true },
    { kind: 'CONDITION', name: 'Asma', severity: 'LEVE' },
  ],
};

describe('GET /students/:id/health — who reads the full record', () => {
  it.each(['admin', 'guardian', 'nurseStaff', 'nurseTeacher'])('%s reads it', async (who) => {
    const record = await build(callers[who]).service.get('ana');
    expect(record).toMatchObject({ bloodType: 'O+', medications: 'Ibuprofeno', emergencyPlan: { name: 'plan.pdf', mimeType: 'application/pdf' } });
    expect(record.items.map((i) => i.name)).toEqual(['Maní', 'Asma']);
    expect(JSON.stringify(record)).not.toContain(PLAN_KEY);
  });

  it.each([
    ['staff without VIEW_STUDENT_HEALTH', 'staff'],
    ['a teacher without VIEW_STUDENT_HEALTH', 'teacher'],
    ['the student, even with the permission', 'self'],
    ['a teacher with the permission who does not teach them', 'unrelatedTeacher'],
    ['an admin of another organization', 'otherOrgAdmin'],
    ['a nurse of another organization', 'otherOrgNurse'],
  ])('refuses %s', async (_who, key) => {
    await expect(build(callers[key]).service.get('ana')).rejects.toMatchObject({ status: 403 });
  });

  it('returns an empty record when none was saved', async () => {
    const record = await build(callers['admin'], { health: null, items: [] }).service.get('ana');
    expect(record).toEqual({ bloodType: '', medications: '', items: [], emergencyPlan: null });
  });

  it('logs the read for staff, never for the guardian', async () => {
    const nurse = build(callers['nurseStaff']);
    await nurse.service.get('ana');
    expect(nurse.prisma.profileAccessLog.createMany).toHaveBeenCalledWith({
      data: [{ organizationId: 'org-1', subjectType: 'STUDENT', subjectId: 'ana', section: 'health', actorId: 'u-nurse' }],
    });
    const guardian = build(callers['guardian']);
    await guardian.service.get('ana');
    expect(guardian.prisma.profileAccessLog.createMany).not.toHaveBeenCalled();
  });
});

describe('PUT /students/:id/health — who replaces the record', () => {
  it.each(['admin', 'nurseStaff', 'nurseTeacher'])('%s may', async (who) => {
    const { service, store } = build(callers[who]);
    const saved = await service.replace('ana', GOOD);
    expect(saved.bloodType).toBe('A+');
    expect(store.items).toHaveLength(2);
  });

  it.each([
    ['staff without VIEW_STUDENT_HEALTH', 'staff'],
    ['a teacher without VIEW_STUDENT_HEALTH', 'teacher'],
    ['a linked guardian (they request changes in S07)', 'guardian'],
    ['the student', 'self'],
    ['an unrelated teacher', 'unrelatedTeacher'],
    ['an admin of another organization', 'otherOrgAdmin'],
    ['a nurse of another organization', 'otherOrgNurse'],
  ])('refuses %s and leaves the record as it was', async (_who, key) => {
    const { service, store, prisma, storage } = build(callers[key]);
    await expect(service.replace('ana', GOOD)).rejects.toMatchObject({ status: 403 });
    expect(store.items.map((i) => i.id)).toEqual(['i1', 'i2']);
    expect(store.health?.bloodType).toBe('O+');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('requires VIEW_STUDENT_HEALTH on the write routes, so staff without it get 403 at the guard', () => {
    for (const route of ['replace', 'planUploadUrl'] as const) {
      expect(Reflect.getMetadata(PERMISSIONS_KEY, StudentHealthController.prototype[route])).toEqual([Perm.VIEW_STUDENT_HEALTH]);
    }
    expect(Reflect.getMetadata(PERMISSIONS_KEY, StudentHealthController.prototype.get)).toEqual([Perm.VIEW_STUDENTS, Perm.VIEW_GRADES]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, StudentHealthController.prototype.planUrl)).toEqual([Perm.VIEW_STUDENTS, Perm.VIEW_GRADES]);
  });

  it('creates the record when the student has none', async () => {
    const { service, store } = build(callers['admin'], { health: null, items: [] });
    await service.replace('ana', GOOD);
    expect(store.health).toMatchObject({ studentId: 'ana', bloodType: 'A+', medications: 'Salbutamol' });
    expect(store.items).toHaveLength(2);
  });
});

describe('PUT /students/:id/health — the items', () => {
  it('stores trimmed values in list order, hidden by default', async () => {
    const { service, store } = build(callers['admin']);
    const saved = await service.replace('ana', GOOD);
    expect(store.items.map(({ kind, name, severity, showInClassroom, position }) => ({ kind, name, severity, showInClassroom, position }))).toEqual([
      { kind: 'ALLERGY', name: 'Penicilina', severity: 'SEVERA', showInClassroom: true, position: 0 },
      { kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false, position: 1 },
    ]);
    expect(store.health?.medications).toBe('Salbutamol');
    expect(saved.items.map((i) => i.name)).toEqual(['Penicilina', 'Asma']);
  });

  it('replaces the whole list, not appends, and accepts an empty one', async () => {
    const { service, store } = build(callers['admin']);
    await service.replace('ana', { items: [{ kind: 'CONDITION', name: 'Solo', severity: 'MODERADA' }] });
    expect(store.items.map((i) => i.name)).toEqual(['Solo']);
    await service.replace('ana', { items: [] });
    expect(store.items).toEqual([]);
  });

  it('is atomic: a failure while inserting leaves the old items and the old record', async () => {
    const { service, store, fail, outside, prisma } = build(callers['admin']);
    fail.createMany = true;
    await expect(service.replace('ana', GOOD)).rejects.toThrow('db down');
    expect(store.items.map((i) => i.id)).toEqual(['i1', 'i2']);
    expect(store.health).toMatchObject({ bloodType: 'O+', medications: 'Ibuprofeno' });
    // Every write went through the transaction client.
    expect(outside.studentHealthItem.deleteMany).not.toHaveBeenCalled();
    expect(outside.studentHealthItem.createMany).not.toHaveBeenCalled();
    expect(outside.studentHealth.upsert).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('does not delete the old plan when the save fails', async () => {
    const { service, fail, storage } = build(callers['admin']);
    fail.createMany = true;
    await expect(service.replace('ana', { ...GOOD, emergencyPlan: null })).rejects.toThrow('db down');
    expect(storage.remove).not.toHaveBeenCalled();
  });
});

describe('PUT /students/:id/health — validation', () => {
  const put = (body: unknown) => {
    const built = build(callers['admin']);
    return { result: built.service.replace('ana', body), ...built };
  };
  const item = (extra: Record<string, unknown>) => ({ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', ...extra });

  it.each([
    [{ items: [item({ severity: 'GRAVE' })] }, 'Elemento 1: elige la severidad (leve, moderada o severa).'],
    [{ items: [item({ severity: undefined })] }, 'Elemento 1: elige la severidad (leve, moderada o severa).'],
    [{ items: [item({ severity: 'severa' })] }, 'Elemento 1: elige la severidad (leve, moderada o severa).'],
    [{ items: [item({ name: '  ' })] }, 'Elemento 1: escribe el nombre.'],
    [{ items: [item({ name: undefined })] }, 'Elemento 1: escribe el nombre.'],
    [{ items: [item({ name: 'x'.repeat(121) })] }, 'Elemento 1: el nombre es demasiado largo.'],
    [{ items: [item({ kind: 'OTHER' })] }, 'Elemento 1: elige si es alergia o condición.'],
    [{ items: [item({ showInClassroom: 'yes' })] }, 'Elemento 1: «Mostrar en el aula» debe ser sí o no.'],
    [{ items: [item({}), item({ name: '' })] }, 'Elemento 2: escribe el nombre.'],
    [{ items: [null] }, 'Elemento 1: escribe el nombre.'],
    [{ items: 'x' }, 'La lista de alergias y condiciones no es válida.'],
    [{ bloodType: 'O positivo 123' }, 'El tipo de sangre no es válido.'],
    [{ medications: 'x'.repeat(2001) }, 'Los medicamentos son demasiado largos.'],
    [{ items: Array.from({ length: 31 }, (_, i) => item({ name: `A${i}` })) }, 'Solo puedes registrar hasta 30 alergias y condiciones.'],
  ])('refuses %j', async (body, message) => {
    const { result, store } = put(body);
    await expect(result).rejects.toMatchObject({ status: 400, message });
    expect(store.items.map((i) => i.id)).toEqual(['i1', 'i2']);
  });

  it('accepts all three severities and both kinds', () => {
    const rows = normalizeHealth(
      { items: ['LEVE', 'MODERADA', 'SEVERA'].flatMap((severity) => ['ALLERGY', 'CONDITION'].map((kind) => item({ kind, severity }))) },
      PREFIX,
    );
    expect(rows.items).toHaveLength(6);
  });

  it('keeps a legacy blood type that is not one of the eight', () => {
    expect(normalizeHealth({ bloodType: ' O positivo ' }, PREFIX).bloodType).toBe('O positivo');
  });

  it('accepts a blank blood type and a missing body', () => {
    expect(normalizeHealth({ bloodType: '' }, PREFIX)).toMatchObject({ bloodType: '', items: [], plan: undefined });
    expect(normalizeHealth(undefined, PREFIX)).toMatchObject({ bloodType: '', medications: '', items: [] });
  });
});

describe('the emergency plan on PUT', () => {
  it('keeps the plan when `emergencyPlan` is absent, and deletes nothing', async () => {
    const { service, store, storage } = build(callers['admin']);
    const saved = await service.replace('ana', GOOD);
    expect(store.health?.emergencyPlanKey).toBe(PLAN_KEY);
    expect(saved.emergencyPlan).toEqual({ name: 'plan.pdf', mimeType: 'application/pdf' });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('sets a new plan and deletes the old object', async () => {
    const { service, store, storage } = build(callers['admin']);
    const key = `${PREFIX}new.png`;
    const saved = await service.replace('ana', { ...GOOD, emergencyPlan: { storageKey: key, name: ' Plan Ana.png ' } });
    expect(store.health).toMatchObject({ emergencyPlanKey: key, emergencyPlanName: 'Plan Ana.png', emergencyPlanMime: 'image/png' });
    expect(saved.emergencyPlan).toEqual({ name: 'Plan Ana.png', mimeType: 'image/png' });
    expect(storage.remove).toHaveBeenCalledWith(PLAN_KEY);
  });

  it('removes the plan with null and deletes the object', async () => {
    const { service, store, storage } = build(callers['admin']);
    const saved = await service.replace('ana', { ...GOOD, emergencyPlan: null });
    expect(store.health).toMatchObject({ emergencyPlanKey: null, emergencyPlanName: null, emergencyPlanMime: null });
    expect(saved.emergencyPlan).toBeNull();
    expect(storage.remove).toHaveBeenCalledWith(PLAN_KEY);
  });

  it('does not delete the object when the same key is sent again', async () => {
    const { service, storage } = build(callers['admin']);
    await service.replace('ana', { ...GOOD, emergencyPlan: { storageKey: PLAN_KEY, name: 'plan.pdf' } });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it.each([
    ['another student', 'student-health/org-1/bea/x.pdf'],
    ['another organization', 'student-health/org-2/ana/x.pdf'],
    ['a photo key', 'profile-photos/students/ana/1.jpg'],
    ['a nested path', `${PREFIX}a/b.pdf`],
    ['a path trick', `${PREFIX}../bea/x.pdf`],
    ['a wrong extension', `${PREFIX}x.exe`],
    ['no key', undefined],
  ])('refuses a plan key of %s', async (_what, storageKey) => {
    const { service, store, storage } = build(callers['admin']);
    await expect(service.replace('ana', { ...GOOD, emergencyPlan: { storageKey, name: 'x.pdf' } })).rejects.toMatchObject({ status: 400 });
    expect(store.health?.emergencyPlanKey).toBe(PLAN_KEY);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('refuses a plan without a name', async () => {
    const { service } = build(callers['admin']);
    await expect(service.replace('ana', { emergencyPlan: { storageKey: `${PREFIX}x.pdf`, name: ' ' } })).rejects.toMatchObject({ status: 400 });
  });

  it('keys live under student-health/{organizationId}/{studentId}/', () => {
    expect(healthPlanPrefix('org-1', 'ana')).toBe(PREFIX);
    expect(() => assertValidPlanKey(PREFIX, `${PREFIX}a-b_1.jpg`)).not.toThrow();
  });
});

describe('POST /students/:id/health/plan-upload-url', () => {
  it('signs an upload under the student prefix for a writer', async () => {
    const { service, storage } = build(callers['nurseStaff']);
    const result = await service.createPlanUploadUrl('ana', 'application/pdf', 1024);
    expect(storage.createUploadUrl).toHaveBeenCalledWith(PREFIX, 'application/pdf', 1024);
    expect(result.storageKey.startsWith(PREFIX)).toBe(true);
  });

  it.each([
    ['a guardian', 'guardian'],
    ['the student', 'self'],
    ['staff without VIEW_STUDENT_HEALTH', 'staff'],
    ['a nurse of another organization', 'otherOrgNurse'],
  ])('refuses %s', async (_who, key) => {
    const { service, storage } = build(callers[key]);
    await expect(service.createPlanUploadUrl('ana', 'application/pdf', 1024)).rejects.toMatchObject({ status: 403 });
    expect(storage.createUploadUrl).not.toHaveBeenCalled();
  });

  it.each([
    ['text/plain', 1024],
    ['image/webp', 1024],
    ['application/pdf', 10 * 1024 * 1024 + 1],
    ['application/pdf', 0],
    ['application/pdf', 1.5],
    ['application/pdf', '1024'],
    [undefined, 1024],
  ])('refuses %s of %s bytes', async (mimeType, size) => {
    const { service, storage } = build(callers['admin']);
    await expect(service.createPlanUploadUrl('ana', mimeType as never, size as never)).rejects.toMatchObject({ status: 400 });
    expect(storage.createUploadUrl).not.toHaveBeenCalled();
  });

  it('accepts PDF, JPG and PNG up to exactly 10 MB', () => {
    expect(assertValidPlanUpload('application/pdf', 10 * 1024 * 1024)).toBe('pdf');
    expect(assertValidPlanUpload('image/jpeg', 1)).toBe('jpg');
    expect(assertValidPlanUpload('image/png', 1)).toBe('png');
  });
});

describe('GET /students/:id/health/plan-url — who opens the plan (decided 2026-12-07)', () => {
  it.each([
    ['admin', 'admin'],
    ['a guardian', 'guardian'],
    ['staff (alerts row)', 'staff'],
    ['a course teacher (alerts row)', 'teacher'],
    ['a nurse', 'nurseStaff'],
  ])('%s gets a short-lived URL', async (_who, key) => {
    const { service, storage } = build(callers[key]);
    expect(await service.planUrl('ana')).toEqual({ url: `https://r2/get?key=${PLAN_KEY}`, name: 'plan.pdf', mimeType: 'application/pdf' });
    expect(storage.url).toHaveBeenCalledWith(PLAN_KEY);
  });

  it.each([
    ['the student, even with VIEW_STUDENT_HEALTH', 'self'],
    ['an unrelated teacher', 'unrelatedTeacher'],
    ['an admin of another organization', 'otherOrgAdmin'],
    ['a nurse of another organization', 'otherOrgNurse'],
  ])('refuses %s', async (_who, key) => {
    const { service, storage } = build(callers[key]);
    await expect(service.planUrl('ana')).rejects.toMatchObject({ status: 403 });
    expect(storage.url).not.toHaveBeenCalled();
  });

  it('answers 404 when the student has no plan', async () => {
    const { service, storage } = build(callers['teacher'], { health: { ...seeded().health!, emergencyPlanKey: null, emergencyPlanName: null, emergencyPlanMime: null }, items: [] });
    await expect(service.planUrl('ana')).rejects.toMatchObject({ status: 404 });
    expect(storage.url).not.toHaveBeenCalled();
    await expect(build(callers['teacher'], { health: null, items: [] }).service.planUrl('ana')).rejects.toMatchObject({ status: 404 });
  });

  it('logs the plan being opened by staff and teachers, not by the guardian', async () => {
    const teacher = build(callers['teacher']);
    await teacher.service.planUrl('ana');
    expect(teacher.prisma.profileAccessLog.createMany).toHaveBeenCalledWith({
      data: [{ organizationId: 'org-1', subjectType: 'STUDENT', subjectId: 'ana', section: 'health', actorId: 'u-teacher' }],
    });
    const guardian = build(callers['guardian']);
    await guardian.service.planUrl('ana');
    expect(guardian.prisma.profileAccessLog.createMany).not.toHaveBeenCalled();
  });
});

describe('classroom alerts (BR .7)', () => {
  it('keeps only the shown items, as kind, name and severity', () => {
    const alerts = healthAlerts([
      { kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true },
      { kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false },
    ]);
    expect(alerts).toEqual([{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA' }]);
  });
});

describe('CSV import of the old health columns', () => {
  it('maps them as the migration does: allergies shown, notes hidden, both Moderada', () => {
    expect(importedHealth({ bloodType: ' O+ ', allergies: ' Maní ', medicalNotes: 'Asma leve' })).toEqual({
      bloodType: 'O+',
      items: [
        { kind: 'ALLERGY', name: 'Maní', severity: 'MODERADA', showInClassroom: true, position: 0 },
        { kind: 'CONDITION', name: 'Asma leve', severity: 'MODERADA', showInClassroom: false, position: 1 },
      ],
    });
  });

  it('puts a lone note first, keeps a lone blood type, and returns null when all are blank', () => {
    expect(importedHealth({ medicalNotes: 'Diabetes' })?.items).toEqual([
      { kind: 'CONDITION', name: 'Diabetes', severity: 'MODERADA', showInClassroom: false, position: 0 },
    ]);
    expect(importedHealth({ bloodType: 'A-' })).toEqual({ bloodType: 'A-', items: [] });
    expect(importedHealth({ bloodType: ' ', allergies: 3 })).toBeNull();
    expect(importedHealth({})).toBeNull();
  });
});

describe('StudentHealthStorage without storage settings', () => {
  const storage = new StudentHealthStorage(new ConfigService({}));

  it('answers 503 for an upload or a link, after validating the upload', async () => {
    await expect(storage.createUploadUrl(PREFIX, 'application/pdf', 10)).rejects.toMatchObject({ status: 503, message: HEALTH_STORAGE_UNAVAILABLE });
    await expect(storage.createUploadUrl(PREFIX, 'text/plain', 10)).rejects.toMatchObject({ status: 400 });
    await expect(storage.url(PLAN_KEY)).rejects.toMatchObject({ status: 503 });
  });

  it('removes nothing without error', async () => {
    await expect(storage.remove(PLAN_KEY)).resolves.toBeUndefined();
  });
});
