// Serve the auth guards/decorators and stub the heavy collaborators of the students module.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  AuthService: class {},
  OnboardingStep: {},
  sendUserInvitation: jest.fn(),
}));
jest.mock('@/api-contracts', () => ({
  ...jest.requireActual('../../../../../libs/api-contracts/src/lib/pagination-meta.dto'),
  FetchDataQueryDto: class {},
}));
jest.mock('@/shared', () => ({
  ...jest.requireActual('../../../../../libs/shared/src/lib/app-link'),
  TransformDateToNoon: () => () => undefined,
}));
jest.mock('../communication/channel-audience', () => ({ audienceMembers: jest.fn(), channelStudentWhere: jest.fn() }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {} }));
jest.mock('bcrypt', () => ({}));
jest.mock('qrcode', () => ({}));
jest.mock('../grades/grades.service', () => ({ GradesService: class {} }));
jest.mock('../students/student-summary.service', () => ({ StudentSummaryService: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../courses/course-roster', () => ({
  ...jest.requireActual('../courses/course-roster'),
  syncStudentPlan: jest.fn(async () => undefined),
}));

import { Perm, PERMISSIONS_KEY } from '@/auth';
import { Logger } from '@nestjs/common';
import { HouseholdsService } from '../households/households.service';
import { StudentHealthService } from '../students/student-health.service';
import { StudentsService } from '../students/students.service';
import { reviewableSections } from './change-request-sections';
import { ChangeRequestsController, StudentChangeRequestsController } from './change-requests.controller';
import { ChangeRequestsService, REQUEST_REVIEWED } from './change-requests.service';

/**
 * PPL-002-S07: guardian change requests (FR .13, BR .6). Org 1: Ana and her brother Bob share household H1; Ana's
 * guardians are u-parent and u-parent2, her homeroom teacher is u-homeroom. Org 2 has Far and an admin.
 */

type Json = Record<string, any>;
interface Stu {
  id: string;
  organizationId: string;
  userId: string | null;
  firstName: string;
  middleName: string | null;
  fatherName: string;
  motherName: string | null;
  preferredName: string | null;
  documentId: string;
  birthDate: Date;
  gender: string;
  phone: string | null;
  householdId: string;
  parentUserIds: string[];
  homeroomUserId: string | null;
}
interface Req {
  id: string;
  organizationId: string;
  studentId: string;
  parentId: string;
  section: string;
  status: string;
  payload: Json;
  snapshot: Json;
  note: string | null;
  reason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}
interface State {
  students: Record<string, Stu>;
  households: Record<string, { id: string; organizationId: string; name: string; address: string; phone: string; addressNeedsReview: boolean }>;
  contacts: { studentId: string; name: string; relationship: string; phone: string; priority: number }[];
  health: { id: string; studentId: string; bloodType: string; medications: string; emergencyPlanKey: string | null; emergencyPlanName: string | null; emergencyPlanMime: string | null } | null;
  items: { id: string; healthId: string; kind: string; name: string; severity: string; showInClassroom: boolean; position: number }[];
  requests: Req[];
  notifications: Json[];
  users: { id: string; organizationId: string; role: string; permissions: string[] }[];
}

const PARENT_NAMES: Record<string, { firstName: string; fatherName: string }> = {
  'u-parent': { firstName: 'Mara', fatherName: 'Pérez' },
  'u-parent2': { firstName: 'Marco', fatherName: 'Pérez' },
  'u-far': { firstName: 'Fara', fatherName: 'Lejos' },
};

const seeded = (): State => {
  const student = (id: string, organizationId: string, householdId: string, over: Partial<Stu> = {}): Stu => ({
    id,
    organizationId,
    userId: `u-${id}`,
    firstName: id[0].toUpperCase() + id.slice(1),
    middleName: null,
    fatherName: 'Méndez',
    motherName: null,
    preferredName: null,
    documentId: '8-100-200',
    birthDate: new Date('2015-03-02T12:00:00.000Z'),
    gender: 'FEMALE',
    phone: null,
    householdId,
    parentUserIds: [],
    homeroomUserId: 'u-homeroom',
    ...over,
  });
  return {
    students: {
      ana: student('ana', 'org-1', 'h1', { parentUserIds: ['u-parent', 'u-parent2'] }),
      bob: student('bob', 'org-1', 'h1', { documentId: '8-300-400', gender: 'MALE', parentUserIds: ['u-parent'] }),
      far: student('far', 'org-2', 'h2', { fatherName: 'Lejos', parentUserIds: ['u-far'] }),
    },
    households: {
      h1: { id: 'h1', organizationId: 'org-1', name: 'Familia Méndez', address: 'Calle 2', phone: '6000-0000', addressNeedsReview: true },
      h2: { id: 'h2', organizationId: 'org-2', name: 'Familia Lejos', address: 'Av. 9', phone: '', addressNeedsReview: false },
    },
    contacts: [{ studentId: 'ana', name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102', priority: 1 }],
    health: { id: 'h-ana', studentId: 'ana', bloodType: 'O+', medications: 'Ibuprofeno', emergencyPlanKey: 'student-health/org-1/ana/0b6f.pdf', emergencyPlanName: 'plan.pdf', emergencyPlanMime: 'application/pdf' },
    items: [{ id: 'i1', healthId: 'h-ana', kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true, position: 0 }],
    requests: [],
    notifications: [],
    users: [
      { id: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] },
      { id: 'u-sec', organizationId: 'org-1', role: 'Secretaría', permissions: [Perm.MANAGE_STUDENTS] },
      { id: 'u-nurse', organizationId: 'org-1', role: 'Enfermería', permissions: [Perm.VIEW_STUDENT_HEALTH] },
      { id: 'u-teacher', organizationId: 'org-1', role: 'TEACHER', permissions: [Perm.VIEW_STUDENTS] },
      { id: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] },
    ],
  };
};

/** A store with transactions: a failed callback leaves the rows it started from. */
function fakeDb() {
  const store = { s: seeded() };
  let seq = 0;
  const flags = { failNotification: false, failContacts: false, raceOnCreate: false };

  const studentView = (ref: { s: State }, stu: Stu, select?: Json) => {
    const household = ref.s.households[stu.householdId];
    const where = select?.['parents']?.where;
    return {
      ...stu,
      parents: stu.parentUserIds.map((u) => ({ id: `par-${u}`, userId: u })).filter((p) => !where || p.userId === where.userId),
      classGroup: { teacher: { userId: stu.homeroomUserId } },
      household: household && {
        name: household.name,
        address: household.address,
        phone: household.phone,
        students: Object.values(ref.s.students)
          .filter((x) => x.householdId === household.id)
          .map(({ id, firstName, fatherName }) => ({ id, firstName, fatherName })),
      },
    };
  };
  const withRelations = (ref: { s: State }, r: Req) => {
    const guardianUser = r.parentId.replace('par-', '');
    return { ...r, student: studentView(ref, ref.s.students[r.studentId]), parent: { id: r.parentId, userId: guardianUser, ...PARENT_NAMES[guardianUser] } };
  };
  const matches = (r: Json, where: Json) =>
    Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(r[k]) : r[k] === v));
  const healthView = (ref: { s: State }) =>
    ref.s.health && { ...ref.s.health, items: ref.s.items.filter((i) => i.healthId === ref.s.health!.id).sort((a, b) => a.position - b.position) };

  const delegates = (ref: { s: State }) => ({
    student: {
      findUnique: jest.fn(async ({ where, select }: Json) => (ref.s.students[where.id] ? studentView(ref, ref.s.students[where.id], select) : null)),
      findUniqueOrThrow: jest.fn(async ({ where, select }: Json) => studentView(ref, ref.s.students[where.id], select)),
      update: jest.fn(async ({ where, data }: Json) => {
        Object.assign(ref.s.students[where.id], data);
        return studentView(ref, ref.s.students[where.id]);
      }),
    },
    courseEnrollment: { findMany: jest.fn(async () => []) },
    household: {
      findFirst: jest.fn(async ({ where }: Json) => {
        const h = ref.s.households[where.id];
        return h && h.organizationId === where.organizationId ? h : null;
      }),
      update: jest.fn(async ({ where, data }: Json) => Object.assign(ref.s.households[where.id], data)),
    },
    emergencyContact: {
      deleteMany: jest.fn(async ({ where }: Json) => {
        ref.s.contacts = ref.s.contacts.filter((c) => c.studentId !== where.studentId);
      }),
      createMany: jest.fn(async ({ data }: Json) => {
        if (flags.failContacts) throw new Error('db down');
        ref.s.contacts.push(...data);
      }),
      findMany: jest.fn(async ({ where }: Json) => ref.s.contacts.filter((c) => c.studentId === where.studentId).sort((a, b) => a.priority - b.priority)),
    },
    studentHealth: {
      findUnique: jest.fn(async ({ where }: Json) => (ref.s.health && ref.s.health.studentId === where.studentId ? healthView(ref) : null)),
      findUniqueOrThrow: jest.fn(async () => healthView(ref)),
      upsert: jest.fn(async ({ create, update }: Json) => {
        ref.s.health = ref.s.health ? { ...ref.s.health, ...update } : { id: 'h-new', emergencyPlanKey: null, emergencyPlanName: null, emergencyPlanMime: null, ...create };
        return { id: ref.s.health!.id };
      }),
    },
    studentHealthItem: {
      deleteMany: jest.fn(async ({ where }: Json) => {
        ref.s.items = ref.s.items.filter((i) => i.healthId !== where.healthId);
      }),
      createMany: jest.fn(async ({ data }: Json) => {
        ref.s.items.push(...data.map((d: Json) => ({ ...d, id: `n${++seq}` })));
      }),
    },
    studentChangeRequest: {
      findUnique: jest.fn(async ({ where }: Json) => {
        const r = ref.s.requests.find((x) => x.id === where.id);
        return r ? withRelations(ref, r) : null;
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: Json) => withRelations(ref, ref.s.requests.find((x) => x.id === where.id)!)),
      findMany: jest.fn(async ({ where, skip = 0, take = 100, orderBy }: Json) => {
        const rows = ref.s.requests.filter((r) => matches(r, where)).sort((a, b) => (orderBy?.createdAt === 'desc' ? b.createdAt.getTime() - a.createdAt.getTime() : a.createdAt.getTime() - b.createdAt.getTime()));
        return rows.slice(skip, skip + take).map((r) => withRelations(ref, r));
      }),
      count: jest.fn(async ({ where }: Json) => ref.s.requests.filter((r) => matches(r, where)).length),
      create: jest.fn(async ({ data }: Json) => {
        const open = ref.s.requests.some((r) => r.status === 'OPEN' && r.studentId === data.studentId && r.parentId === data.parentId && r.section === data.section);
        if (flags.raceOnCreate || (data.status === 'OPEN' && open)) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        const row: Req = { id: `cr-${++seq}`, reason: null, reviewedById: null, reviewedAt: null, createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, seq)), ...data };
        ref.s.requests.push(row);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: Json) => {
        const hit = ref.s.requests.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
    notification: {
      findMany: jest.fn(async ({ where }: Json) => ref.s.notifications.filter((n) => where.relatedId.in.includes(n['relatedId']) && n['type'] === where.type)),
      create: jest.fn(async ({ data }: Json) => {
        if (flags.failNotification) throw new Error('db down');
        ref.s.notifications.push(data);
        return data;
      }),
    },
    user: {
      findMany: jest.fn(async ({ where }: Json) =>
        ref.s.users.filter((u) => {
          if (u.organizationId !== where.organizationId || (where.id && u.id === where.id.not)) return false;
          return where.OR.some((clause: Json) => {
            const name = clause.role.name;
            if (name.in) return name.in.includes(u.role);
            return !name.notIn.includes(u.role) && u.permissions.includes(clause.role.permissions.some.descriptiveId);
          });
        }).map((u) => ({ id: u.id })),
      ),
    },
  });

  const outside = {
    get s() {
      return store.s;
    },
    set s(value: State) {
      store.s = value;
    },
  };
  const prisma: Json = {
    ...delegates(outside),
    $transaction: jest.fn(async (arg: unknown) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      const draft = { s: structuredClone(store.s) };
      const result = await (arg as (tx: unknown) => Promise<unknown>)(delegates(draft));
      store.s = draft.s;
      return result;
    }),
  };
  return { prisma, store, flags };
}

type Caller = { userId: string; role: string; organizationId: string | null; permissions?: string[] };
const callers: Record<string, Caller> = {
  admin: { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' },
  staff: { userId: 'u-sec', role: 'Secretaría', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS] },
  // A custom role with both permissions reaches the staff row, with full health access.
  staffHealth: { userId: 'u-sec-health', role: 'Secretaría + Salud', organizationId: 'org-1', permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH] },
  // Health only: no `staff` row, and no relationship with Ana, so the direct health save refuses them too.
  nurse: { userId: 'u-nurse', role: 'Enfermería', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENT_HEALTH] },
  teacher: { userId: 'u-homeroom', role: 'TEACHER', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  student: { userId: 'u-ana', role: 'STUDENT', organizationId: 'org-1', permissions: [Perm.VIEW_STUDENTS] },
  guardian: { userId: 'u-parent', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_GRADES] },
  guardian2: { userId: 'u-parent2', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_GRADES] },
  stranger: { userId: 'u-stranger', role: 'PARENT', organizationId: 'org-1', permissions: [Perm.VIEW_GRADES] },
  otherOrgAdmin: { userId: 'u-admin2', role: 'ORG_ADMIN', organizationId: 'org-2' },
  otherOrgGuardian: { userId: 'u-far', role: 'PARENT', organizationId: 'org-2', permissions: [Perm.VIEW_GRADES] },
};

function build(prisma: Json, user: Caller) {
  const request = { user };
  const students = new StudentsService(prisma as never, {} as never, request as never);
  const storage = { remove: jest.fn(async () => undefined) };
  const health = new StudentHealthService(prisma as never, students, storage as never, request as never);
  const households = new HouseholdsService(prisma as never, students, request as never);
  return { service: new ChangeRequestsService(prisma as never, students, households, health, request as never), storage };
}

const PAGE = { page: 1, pageSize: 20, skip: 0 } as never;

/** A valid payload per section, each changing something. */
const PAYLOADS: Record<string, Json> = {
  PERSONAL: { firstName: ' Anita ', preferredName: 'Ani', birthDate: '2015-04-05', phone: '6000-1111' },
  HOUSEHOLD: { address: ' Calle 50, Casa 12 ', phone: '6000-9999' },
  EMERGENCY_CONTACTS: { emergencyContacts: [{ name: ' Abuelo Luis ', relationship: 'Abuelo', phone: '+507 6000 0104' }, { name: 'Tía Rosa', phone: '555-0102' }] },
  HEALTH: { bloodType: 'A+', medications: 'Salbutamol', items: [{ kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: true }] },
};
const SECTIONS = Object.keys(PAYLOADS);

beforeAll(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});

async function send(db: ReturnType<typeof fakeDb>, who = 'guardian', section = 'HOUSEHOLD', payload: Json = PAYLOADS[section], note?: string, studentId = 'ana') {
  return build(db.prisma, callers[who]).service.create(studentId, { section: section as never, payload, note });
}

describe('POST /students/:id/change-requests — who may ask', () => {
  it.each(SECTIONS)('a linked guardian sends a %s request: validated payload, snapshot of the current values, note, OPEN', async (section) => {
    const db = fakeDb();
    const view = await send(db, 'guardian', section, PAYLOADS[section], '  Nos mudamos  ');
    expect(view).toMatchObject({ studentId: 'ana', section, status: 'OPEN', note: 'Nos mudamos', reason: null });
    const [row] = db.store.s.requests;
    expect(row).toMatchObject({ organizationId: 'org-1', parentId: 'par-u-parent', status: 'OPEN', reviewedById: null });
    expect(Object.keys(row.snapshot)).toEqual(Object.keys(row.payload));
  });

  it('stores the trimmed proposed values and the values they replace', async () => {
    const db = fakeDb();
    await send(db, 'guardian', 'HOUSEHOLD');
    expect(db.store.s.requests[0]).toMatchObject({ payload: { address: 'Calle 50, Casa 12', phone: '6000-9999' }, snapshot: { address: 'Calle 2', phone: '6000-0000' } });
    await send(db, 'guardian', 'PERSONAL');
    expect(db.store.s.requests[1]).toMatchObject({
      payload: { firstName: 'Anita', preferredName: 'Ani', birthDate: '2015-04-05', phone: '6000-1111' },
      snapshot: { firstName: 'Ana', preferredName: '', birthDate: '2015-03-02', phone: '' },
    });
  });

  it.each(['admin', 'staff', 'staffHealth', 'teacher', 'student', 'stranger', 'guardian2OfAnother', 'otherOrgAdmin', 'otherOrgGuardian'])(
    '%s gets 403 and nothing is stored',
    async (who) => {
      const db = fakeDb();
      const caller = who === 'guardian2OfAnother' ? { ...callers['guardian2'], userId: 'u-parent3' } : callers[who];
      await expect(build(db.prisma, caller).service.create('ana', { section: 'HOUSEHOLD', payload: PAYLOADS['HOUSEHOLD'] })).rejects.toMatchObject({ status: 403 });
      expect(db.store.s.requests).toEqual([]);
    },
  );

  it('refuses a guardian of another child of the same school (their link is to Bob only)', async () => {
    const db = fakeDb();
    db.store.s.students['bob'].parentUserIds = ['u-bob-parent'];
    await expect(send(db, 'guardian', 'HOUSEHOLD', PAYLOADS['HOUSEHOLD'], undefined, 'bob')).rejects.toMatchObject({ status: 403 });
  });

  it('sends it to the guardian routes with VIEW_STUDENTS or VIEW_GRADES (OR), the review routes with MANAGE_STUDENTS or VIEW_STUDENT_HEALTH', () => {
    const create = StudentChangeRequestsController.prototype.create;
    expect(Reflect.getMetadata(PERMISSIONS_KEY, create)).toBeUndefined();
    expect(Reflect.getMetadata(PERMISSIONS_KEY, StudentChangeRequestsController)).toEqual([Perm.VIEW_STUDENTS, Perm.VIEW_GRADES]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, ChangeRequestsController)).toEqual([Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH]);
  });
});

describe('POST /students/:id/change-requests — validation at send time (the same rules as a direct save)', () => {
  const bad: [string, string, Json, RegExp | number][] = [
    ['PERSONAL', 'a blank required field', { firstName: '  ' }, 400],
    ['PERSONAL', 'a blank cédula', { documentId: '' }, 400],
    ['PERSONAL', 'a gender outside the enum', { gender: 'OTHER' }, 400],
    ['PERSONAL', 'a birth date that is not a date', { birthDate: 'mañana' }, 400],
    ['PERSONAL', 'a birth date in the future', { birthDate: '2999-01-01' }, 400],
    ['PERSONAL', 'a field a guardian may not request', { classGroupId: 'g2' }, 400],
    ['PERSONAL', 'a non-text value', { firstName: 5 }, 400],
    ['PERSONAL', 'an empty request', {}, 400],
    ['HOUSEHOLD', 'a blank address', { address: '   ' }, 400],
    ['HOUSEHOLD', 'an address over 300 characters', { address: 'x'.repeat(301) }, 400],
    ['HOUSEHOLD', 'the household name', { name: 'Otra familia' }, 400],
    ['EMERGENCY_CONTACTS', 'an empty list', { emergencyContacts: [] }, 400],
    ['EMERGENCY_CONTACTS', 'six contacts', { emergencyContacts: Array.from({ length: 6 }, (_, i) => ({ name: `C${i}`, phone: `600${i}` })) }, 400],
    ['EMERGENCY_CONTACTS', 'a contact without phone', { emergencyContacts: [{ name: 'Ana' }] }, 400],
    ['EMERGENCY_CONTACTS', 'a phone with letters', { emergencyContacts: [{ name: 'Ana', phone: 'llamar' }] }, 400],
    ['HEALTH', 'an item without severity', { items: [{ kind: 'ALLERGY', name: 'Maní' }] }, 400],
    ['HEALTH', 'a blood type over 12 characters', { bloodType: 'x'.repeat(13) }, 400],
    ['HEALTH', 'the emergency plan file', { emergencyPlan: { storageKey: 'student-health/org-1/ana/x.pdf', name: 'plan.pdf' } }, 400],
    ['HEALTH', 'more than 30 items', { items: Array.from({ length: 31 }, (_, i) => ({ kind: 'ALLERGY', name: `A${i}`, severity: 'LEVE' })) }, 400],
  ];
  it.each(bad)('%s: refuses %s with 400 and stores nothing', async (section, _what, payload, status) => {
    const db = fakeDb();
    await expect(send(db, 'guardian', section, payload)).rejects.toMatchObject({ status });
    expect(db.store.s.requests).toEqual([]);
    expect(db.store.s.notifications).toEqual([]);
  });

  it('names the same missing fields as a direct save', async () => {
    await expect(send(fakeDb(), 'guardian', 'PERSONAL', { firstName: '' })).rejects.toMatchObject({ response: { missingFields: ['firstName'] } });
  });

  it.each([
    ['an unknown section', { section: 'PHOTO', payload: {} }],
    ['no section', { payload: {} }],
    ['a payload that is not an object', { section: 'HOUSEHOLD', payload: 'x' }],
    ['a payload that is a list', { section: 'HOUSEHOLD', payload: [] }],
    ['a note over 500 characters', { section: 'HOUSEHOLD', payload: PAYLOADS['HOUSEHOLD'], note: 'n'.repeat(501) }],
    ['a note that is not text', { section: 'HOUSEHOLD', payload: PAYLOADS['HOUSEHOLD'], note: 5 }],
  ])('refuses %s', async (_what, body) => {
    const db = fakeDb();
    await expect(build(db.prisma, callers['guardian']).service.create('ana', body as never)).rejects.toMatchObject({ status: 400 });
    expect(db.store.s.requests).toEqual([]);
  });

  it('accepts a 500-character note and an empty one', async () => {
    const db = fakeDb();
    expect((await send(db, 'guardian', 'HOUSEHOLD', PAYLOADS['HOUSEHOLD'], 'n'.repeat(500))).note).toHaveLength(500);
    expect((await send(db, 'guardian', 'HOUSEHOLD', { address: 'Otra' }, '   ')).note).toBeNull();
  });

  it('refuses a request that changes nothing', async () => {
    const db = fakeDb();
    await expect(send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 2', phone: '6000-0000' })).rejects.toMatchObject({ status: 400, message: 'No hay cambios que solicitar.' });
    await expect(send(db, 'guardian', 'EMERGENCY_CONTACTS', { emergencyContacts: [{ name: 'Tía Rosa', relationship: 'Tía', phone: '555-0102' }] })).rejects.toMatchObject({ status: 400 });
  });

  it('a health request keeps the fields it leaves out', async () => {
    const db = fakeDb();
    await send(db, 'guardian', 'HEALTH', { bloodType: 'A+' });
    expect(db.store.s.requests[0].payload).toEqual({
      bloodType: 'A+',
      medications: 'Ibuprofeno',
      items: [{ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true }],
    });
  });
});

describe('replacing the open request', () => {
  it('moves the guardian’s open request of the section to REPLACED and keeps one OPEN', async () => {
    const db = fakeDb();
    const first = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    const second = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' });
    const byId = Object.fromEntries(db.store.s.requests.map((r) => [r.id, r.status]));
    expect(byId).toEqual({ [first.id]: 'REPLACED', [second.id]: 'OPEN' });
  });

  it('leaves other sections, other guardians and reviewed requests alone', async () => {
    const db = fakeDb();
    const other = await send(db, 'guardian', 'EMERGENCY_CONTACTS');
    const sibling = await send(db, 'guardian2', 'HOUSEHOLD', { address: 'Calle 77' });
    const applied = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    await build(db.prisma, callers['admin']).service.apply(applied.id);
    await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' });
    const status = (id: string) => db.store.s.requests.find((r) => r.id === id)?.status;
    expect([status(other.id), status(sibling.id), status(applied.id)]).toEqual(['OPEN', 'OPEN', 'APPLIED']);
  });

  it('replacing is atomic with the new request: a failed create leaves the open one open', async () => {
    const db = fakeDb();
    const first = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    db.flags.raceOnCreate = true;
    await expect(send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' })).rejects.toMatchObject({ status: 409 });
    expect(db.store.s.requests.map((r) => [r.id, r.status])).toEqual([[first.id, 'OPEN']]);
  });

  it('an applied request is no longer replaced: the guardian can ask again', async () => {
    const db = fakeDb();
    const first = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    await build(db.prisma, callers['admin']).service.apply(first.id);
    await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' });
    expect(db.store.s.requests.map((r) => r.status)).toEqual(['APPLIED', 'OPEN']);
  });
});

describe('GET /students/:id/change-requests — the guardian’s status', () => {
  it('lists the caller’s requests newest first, replaced ones included, and never another guardian’s', async () => {
    const db = fakeDb();
    const a = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    const b = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' });
    await send(db, 'guardian2', 'HEALTH', { bloodType: 'B+' });
    const { requests } = await build(db.prisma, callers['guardian']).service.mine('ana');
    expect(requests.map((r) => [r.id, r.status])).toEqual([[b.id, 'OPEN'], [a.id, 'REPLACED']]);
    expect(requests[0]).not.toHaveProperty('snapshot');
  });

  it('shows the reason of a rejected one', async () => {
    const db = fakeDb();
    const r = await send(db, 'guardian', 'HOUSEHOLD');
    await build(db.prisma, callers['admin']).service.reject(r.id, 'Falta un comprobante');
    expect((await build(db.prisma, callers['guardian']).service.mine('ana')).requests[0]).toMatchObject({ status: 'REJECTED', reason: 'Falta un comprobante' });
  });

  it.each(['teacher', 'student', 'admin', 'stranger', 'otherOrgGuardian'])('%s gets 403', async (who) => {
    await expect(build(fakeDb().prisma, callers[who]).service.mine('ana')).rejects.toMatchObject({ status: 403 });
  });
});

describe('reviewers: GET /change-requests', () => {
  async function seedAll(db: ReturnType<typeof fakeDb>) {
    for (const section of SECTIONS) await send(db, 'guardian', section);
  }
  const listed = async (db: ReturnType<typeof fakeDb>, who: string, status?: string) =>
    (await build(db.prisma, callers[who]).service.list(PAGE, status)) as unknown as { data: { section: string }[]; meta: { total: number } };

  it.each([
    ['admin', ['PERSONAL', 'HOUSEHOLD', 'EMERGENCY_CONTACTS', 'HEALTH']],
    ['staff', ['EMERGENCY_CONTACTS']],
    ['staffHealth', ['EMERGENCY_CONTACTS', 'HEALTH']],
    ['nurse', ['HEALTH']],
  ])('%s sees only %j', async (who, expected) => {
    const db = fakeDb();
    await seedAll(db);
    const result = await listed(db, who);
    expect(result.data.map((r) => r.section).sort()).toEqual([...expected].sort());
    expect(result.meta.total).toBe(expected.length);
  });

  it.each(['teacher', 'student', 'guardian', 'stranger'])('%s gets 403', async (who) => {
    const db = fakeDb();
    await seedAll(db);
    await expect(build(db.prisma, callers[who]).service.list(PAGE)).rejects.toMatchObject({ status: 403 });
  });

  it('a staff member without VIEW_STUDENT_HEALTH never sees health requests (acceptance scenario)', async () => {
    const db = fakeDb();
    await send(db, 'guardian', 'HEALTH');
    expect((await listed(db, 'staff')).data).toEqual([]);
  });

  it('lists only the caller’s organization', async () => {
    const db = fakeDb();
    await send(db, 'guardian', 'HOUSEHOLD');
    await send(db, 'otherOrgGuardian', 'HOUSEHOLD', { address: 'Av. 10' }, undefined, 'far');
    expect((await listed(db, 'admin')).data.map((r: Json) => r['studentId'])).toEqual(['ana']);
    expect((await listed(db, 'otherOrgAdmin')).data.map((r: Json) => r['studentId'])).toEqual(['far']);
  });

  it('filters by status and refuses an unknown one', async () => {
    const db = fakeDb();
    const r = await send(db, 'guardian', 'HOUSEHOLD');
    await send(db, 'guardian', 'PERSONAL');
    await build(db.prisma, callers['admin']).service.reject(r.id, 'No');
    expect((await listed(db, 'admin', 'open')).data.map((x) => x.section)).toEqual(['PERSONAL']);
    expect((await listed(db, 'admin', 'rejected')).data.map((x) => x.section)).toEqual(['HOUSEHOLD']);
    await expect(listed(db, 'admin', 'replaced')).rejects.toMatchObject({ status: 400 });
  });

  it('each row carries the proposed values, the snapshot, the current values and what went stale', async () => {
    const db = fakeDb();
    await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 50, Casa 12' });
    db.store.s.households['h1'].address = 'Calle 3';
    const [item] = (await listed(db, 'admin')).data as unknown as Json[];
    expect(item).toMatchObject({
      student: { id: 'ana', name: 'Ana Méndez' },
      guardian: { name: 'Mara Pérez' },
      payload: { address: 'Calle 50, Casa 12' },
      snapshot: { address: 'Calle 2' },
      current: { address: 'Calle 3' },
      staleFields: ['address'],
      household: { name: 'Familia Méndez', students: [{ id: 'ana', name: 'Ana Méndez' }, { id: 'bob', name: 'Bob Méndez' }] },
    });
  });
});

/** Which callers may review which section, by the rows of the spec's table and the direct-save access of S03/S04/S06. */
const REVIEW: [string, string, boolean][] = [
  ...SECTIONS.flatMap((s) => [['admin', s, true] as [string, string, boolean]]),
  ['staff', 'PERSONAL', false],
  ['staff', 'HOUSEHOLD', false],
  ['staff', 'EMERGENCY_CONTACTS', true],
  ['staff', 'HEALTH', false],
  ['staffHealth', 'PERSONAL', false],
  ['staffHealth', 'HOUSEHOLD', false],
  ['staffHealth', 'EMERGENCY_CONTACTS', true],
  ['staffHealth', 'HEALTH', true],
  // Listed (VIEW_STUDENT_HEALTH) but not able to save health for a student they have no relationship with.
  ['nurse', 'EMERGENCY_CONTACTS', false],
  ['nurse', 'HEALTH', false],
  ['teacher', 'PERSONAL', false],
  ['teacher', 'EMERGENCY_CONTACTS', false],
  ['teacher', 'HEALTH', false],
  ['guardian', 'HOUSEHOLD', false],
  ['student', 'PERSONAL', false],
  ['otherOrgAdmin', 'PERSONAL', false],
  ['otherOrgAdmin', 'HEALTH', false],
];

describe('reviewers × section: apply', () => {
  it.each(REVIEW)('%s on %s: %s', async (who, section, allowed) => {
    const db = fakeDb();
    const request = await send(db, 'guardian', section);
    const before = JSON.stringify([db.store.s.students, db.store.s.households, db.store.s.contacts, db.store.s.health, db.store.s.items]);
    const apply = build(db.prisma, callers[who]).service.apply(request.id);
    if (allowed) {
      await expect(apply).resolves.toMatchObject({ status: 'APPLIED' });
      expect(db.store.s.requests[0]).toMatchObject({ status: 'APPLIED', reviewedById: callers[who].userId });
      expect(db.store.s.requests[0].reviewedAt).toBeInstanceOf(Date);
    } else {
      await expect(apply).rejects.toMatchObject({ status: 403 });
      expect(db.store.s.requests[0]).toMatchObject({ status: 'OPEN', reviewedById: null });
      expect(JSON.stringify([db.store.s.students, db.store.s.households, db.store.s.contacts, db.store.s.health, db.store.s.items])).toBe(before);
    }
  });
});

describe('reviewers × section: reject', () => {
  it.each(REVIEW)('%s on %s: %s', async (who, section, allowed) => {
    const db = fakeDb();
    const request = await send(db, 'guardian', section);
    const reject = build(db.prisma, callers[who]).service.reject(request.id, 'Falta un comprobante');
    if (allowed) {
      await expect(reject).resolves.toMatchObject({ status: 'REJECTED', reason: 'Falta un comprobante' });
      expect(db.store.s.requests[0]).toMatchObject({ status: 'REJECTED', reviewedById: callers[who].userId });
    } else {
      await expect(reject).rejects.toMatchObject({ status: 403 });
      expect(db.store.s.requests[0].status).toBe('OPEN');
    }
  });

  it('requires a reason of at most 500 characters and leaves the request open otherwise', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    const reject = (reason: unknown) => build(db.prisma, callers['admin']).service.reject(request.id, reason);
    for (const reason of [undefined, '', '   ', 5, 'x'.repeat(501)]) await expect(reject(reason)).rejects.toMatchObject({ status: 400 });
    expect(db.store.s.requests[0].status).toBe('OPEN');
    await expect(reject(` ${'x'.repeat(500)} `)).resolves.toMatchObject({ status: 'REJECTED' });
  });

  it('does not touch the record', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    await build(db.prisma, callers['admin']).service.reject(request.id, 'No');
    expect(db.store.s.households['h1'].address).toBe('Calle 2');
  });
});

describe('cross-organization', () => {
  it.each(['apply', 'reject'] as const)('an admin of another organization gets 403 on %s and the request stays open', async (action) => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    const service = build(db.prisma, callers['otherOrgAdmin']).service;
    await expect(action === 'apply' ? service.apply(request.id) : service.reject(request.id, 'No')).rejects.toMatchObject({ status: 403 });
    expect(db.store.s.requests[0].status).toBe('OPEN');
  });

  it('an unknown id is refused like another organization’s, without leaking existence', async () => {
    await expect(build(fakeDb().prisma, callers['admin']).service.apply('nope')).rejects.toMatchObject({ status: 403 });
  });

  it('a guardian of another organization’s child cannot ask for Ana', async () => {
    await expect(send(fakeDb(), 'otherOrgGuardian', 'HOUSEHOLD')).rejects.toMatchObject({ status: 403 });
  });
});

describe('already reviewed', () => {
  const admin = (db: ReturnType<typeof fakeDb>) => build(db.prisma, callers['admin']).service;

  it('applying twice answers 409 "Esta solicitud ya fue revisada." and does not write again', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    await admin(db).apply(request.id);
    db.store.s.households['h1'].address = 'Edited later';
    await expect(admin(db).apply(request.id)).rejects.toMatchObject({ status: 409, message: 'Esta solicitud ya fue revisada.' });
    expect(db.store.s.households['h1'].address).toBe('Edited later');
    expect(REQUEST_REVIEWED).toBe('Esta solicitud ya fue revisada.');
  });

  it.each([
    ['apply', 'apply'],
    ['apply', 'reject'],
    ['reject', 'apply'],
    ['reject', 'reject'],
  ])('%s then %s gets 409', async (first, second) => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    const run = (action: string) => (action === 'apply' ? admin(db).apply(request.id) : admin(db).reject(request.id, 'No'));
    await run(first);
    await expect(run(second)).rejects.toMatchObject({ status: 409, message: REQUEST_REVIEWED });
    expect(db.store.s.requests[0].status).toBe(first === 'apply' ? 'APPLIED' : 'REJECTED');
  });

  it('a replaced request can no longer be applied or rejected', async () => {
    const db = fakeDb();
    const first = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' });
    await expect(admin(db).apply(first.id)).rejects.toMatchObject({ status: 409 });
    await expect(admin(db).reject(first.id, 'No')).rejects.toMatchObject({ status: 409 });
    expect(db.store.s.households['h1'].address).toBe('Calle 2');
  });

  it('a reviewer without the section gets 403, not 409, on a reviewed request', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HEALTH');
    await admin(db).apply(request.id);
    await expect(build(db.prisma, callers['staff']).service.apply(request.id)).rejects.toMatchObject({ status: 403 });
  });
});

describe('stale requests (BR .6)', () => {
  const admin = (db: ReturnType<typeof fakeDb>) => build(db.prisma, callers['admin']).service;

  it('answers 409 with the current and proposed value of each changed field, and writes nothing', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 50, Casa 12', phone: '6000-9999' });
    db.store.s.households['h1'].address = 'Calle 3';
    await expect(admin(db).apply(request.id)).rejects.toMatchObject({
      status: 409,
      response: { code: 'STALE_REQUEST', fields: { address: { current: 'Calle 3', proposed: 'Calle 50, Casa 12' } } },
    });
    const fields = await admin(db).apply(request.id).catch((e) => e.response.fields);
    expect(Object.keys(fields)).toEqual(['address']);
    expect(db.store.s.requests[0]).toMatchObject({ status: 'OPEN', reviewedById: null });
    expect(db.store.s.households['h1']).toMatchObject({ address: 'Calle 3', phone: '6000-0000' });
  });

  it('applies with confirm: true, writing the proposed values over the newer ones', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 50, Casa 12' });
    db.store.s.households['h1'].address = 'Calle 3';
    await expect(admin(db).apply(request.id, { confirm: true })).resolves.toMatchObject({ status: 'APPLIED' });
    expect(db.store.s.households['h1'].address).toBe('Calle 50, Casa 12');
  });

  it.each([[false], [undefined], ['true' as unknown as boolean]])('confirm %j is not a confirmation', async (confirm) => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 50, Casa 12' });
    db.store.s.households['h1'].address = 'Calle 3';
    await expect(admin(db).apply(request.id, { confirm })).rejects.toMatchObject({ status: 409 });
  });

  it('ignores changes to fields the request does not carry', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 50, Casa 12' });
    db.store.s.households['h1'].phone = '6111-1111';
    await expect(admin(db).apply(request.id)).resolves.toMatchObject({ status: 'APPLIED' });
    expect(db.store.s.households['h1']).toMatchObject({ address: 'Calle 50, Casa 12', phone: '6111-1111' });
  });

  it.each([
    ['PERSONAL', (s: State) => (s.students['ana'].firstName = 'Anabel'), 'firstName'],
    ['EMERGENCY_CONTACTS', (s: State) => s.contacts.push({ studentId: 'ana', name: 'Nuevo', relationship: '', phone: '1', priority: 2 }), 'emergencyContacts'],
    ['HEALTH', (s: State) => (s.health!.medications = 'Otra cosa'), 'medications'],
  ])('%s: a changed field is reported by name', async (section, change, field) => {
    const db = fakeDb();
    const request = await send(db, 'guardian', section);
    change(db.store.s);
    const error = await admin(db).apply(request.id).catch((e) => e);
    expect(error.status).toBe(409);
    expect(Object.keys(error.response.fields)).toContain(field);
    expect(db.store.s.requests[0].status).toBe('OPEN');
    await expect(admin(db).apply(request.id, { confirm: true })).resolves.toMatchObject({ status: 'APPLIED' });
  });
});

describe('apply writes through the direct-save code', () => {
  const admin = (db: ReturnType<typeof fakeDb>) => build(db.prisma, callers['admin']);

  it('PERSONAL: the student update path (trimmed, noon birth date, blank → null)', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'PERSONAL', { firstName: 'Anita', preferredName: '', birthDate: '2015-04-05', phone: ' 6000-1111 ' });
    await admin(db).service.apply(request.id);
    expect(db.store.s.students['ana']).toMatchObject({
      firstName: 'Anita',
      preferredName: null,
      birthDate: new Date('2015-04-05T12:00:00.000Z'),
      phone: '6000-1111',
      fatherName: 'Méndez',
    });
  });

  it('PERSONAL: the update path refuses what a direct save refuses, rolling the request back', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'PERSONAL', { firstName: 'Anita' });
    db.store.s.requests[0].payload = { firstName: '' };
    db.store.s.requests[0].snapshot = {};
    await expect(admin(db).service.apply(request.id)).rejects.toMatchObject({ status: 400 });
    expect(db.store.s.requests[0].status).toBe('OPEN');
    expect(db.store.s.students['ana'].firstName).toBe('Ana');
  });

  it('HOUSEHOLD: changes the address for every sibling and clears Revisar dirección', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 50, Casa 12' });
    await admin(db).service.apply(request.id);
    const { students, households } = db.store.s;
    expect([students['ana'].householdId, students['bob'].householdId]).toEqual(['h1', 'h1']);
    expect(households['h1']).toMatchObject({ address: 'Calle 50, Casa 12', phone: '6000-0000', addressNeedsReview: false });
    expect(households['h2'].address).toBe('Av. 9');
  });

  it('EMERGENCY_CONTACTS: replaces the whole list with priorities 1..n', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'EMERGENCY_CONTACTS');
    await admin(db).service.apply(request.id);
    expect(db.store.s.contacts).toEqual([
      { studentId: 'ana', name: 'Abuelo Luis', relationship: 'Abuelo', phone: '+507 6000 0104', priority: 1 },
      { studentId: 'ana', name: 'Tía Rosa', relationship: '', phone: '555-0102', priority: 2 },
    ]);
  });

  it('EMERGENCY_CONTACTS: is atomic with the request; a failed write leaves the old list and the request open', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'EMERGENCY_CONTACTS');
    db.flags.failContacts = true;
    await expect(admin(db).service.apply(request.id)).rejects.toThrow('db down');
    expect(db.store.s.contacts.map((c) => c.name)).toEqual(['Tía Rosa']);
    expect(db.store.s.requests[0]).toMatchObject({ status: 'OPEN', reviewedById: null });
    expect(db.store.s.notifications.filter((n) => n['type'] === 'CHANGE_REQUEST_REVIEWED')).toEqual([]);
  });

  it('HEALTH: replaces the record and its items and never touches the emergency plan file', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HEALTH');
    const { service, storage } = admin(db);
    await service.apply(request.id);
    expect(db.store.s.health).toMatchObject({ bloodType: 'A+', medications: 'Salbutamol', emergencyPlanKey: 'student-health/org-1/ana/0b6f.pdf', emergencyPlanName: 'plan.pdf' });
    expect(db.store.s.items.map((i) => [i.name, i.kind, i.severity, i.showInClassroom, i.position])).toEqual([['Asma', 'CONDITION', 'LEVE', true, 0]]);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('every write runs in the request’s transaction, not on the shared client', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'EMERGENCY_CONTACTS');
    await admin(db).service.apply(request.id);
    expect(db.prisma['emergencyContact'].deleteMany).not.toHaveBeenCalled();
    expect(db.prisma['emergencyContact'].createMany).not.toHaveBeenCalled();
  });

  it('a staff member with MANAGE_STUDENTS and VIEW_STUDENT_HEALTH applies emergency contacts and health', async () => {
    const db = fakeDb();
    const contacts = await send(db, 'guardian', 'EMERGENCY_CONTACTS');
    const health = await send(db, 'guardian', 'HEALTH');
    const { service } = build(db.prisma, callers['staffHealth']);
    await service.apply(contacts.id);
    await service.apply(health.id);
    expect(db.store.s.contacts).toHaveLength(2);
    expect(db.store.s.health?.bloodType).toBe('A+');
  });
});

describe('notifications', () => {
  const kind = (db: ReturnType<typeof fakeDb>, type: string) => db.store.s.notifications.filter((n) => n['type'] === type);

  it.each([
    ['PERSONAL', ['u-admin']],
    ['HOUSEHOLD', ['u-admin']],
    ['EMERGENCY_CONTACTS', ['u-admin', 'u-sec']],
    ['HEALTH', ['u-admin', 'u-nurse']],
  ])('a %s request notifies %j on arrival, in its own organization, never the guardian or a teacher', async (section, recipients) => {
    const db = fakeDb();
    const view = await send(db, 'guardian', section);
    const sent = kind(db, 'CHANGE_REQUEST_RECEIVED');
    expect(sent.map((n) => n['recipientId'])).toEqual(recipients);
    expect(sent[0]).toMatchObject({ relatedId: view.id, organizationId: 'org-1', title: 'Nueva solicitud de cambio' });
    expect(sent[0]['message']).toContain('Mara Pérez');
    expect(sent[0]['message']).toContain('Ana Méndez');
    expect(sent[0]['link']).toContain('/change-requests');
  });

  it('tells the guardian the result: "Aplicamos tu solicitud de cambio para Ana Méndez."', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    await build(db.prisma, callers['admin']).service.apply(request.id);
    const [sent] = kind(db, 'CHANGE_REQUEST_REVIEWED');
    expect(sent).toMatchObject({ recipientId: 'u-parent', message: 'Aplicamos tu solicitud de cambio para Ana Méndez.', relatedId: request.id, studentId: 'ana', organizationId: 'org-1' });
  });

  it('tells the guardian the reason: "Rechazamos tu solicitud de cambio para Ana Méndez: Falta un comprobante"', async () => {
    const db = fakeDb();
    const request = await send(db, 'guardian', 'HOUSEHOLD');
    await build(db.prisma, callers['admin']).service.reject(request.id, 'Falta un comprobante');
    expect(kind(db, 'CHANGE_REQUEST_REVIEWED')[0]).toMatchObject({ recipientId: 'u-parent', message: 'Rechazamos tu solicitud de cambio para Ana Méndez: Falta un comprobante' });
  });

  it('a replaced request notifies reviewers again for the new one only, and the guardian only on a result', async () => {
    const db = fakeDb();
    await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 11' });
    expect(kind(db, 'CHANGE_REQUEST_RECEIVED')).toHaveLength(2);
    expect(kind(db, 'CHANGE_REQUEST_REVIEWED')).toEqual([]);
  });

  it('a notification failure never blocks sending, applying or rejecting', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const db = fakeDb();
    db.flags.failNotification = true;
    const sent = await send(db, 'guardian', 'HOUSEHOLD', { address: 'Calle 10' });
    expect(sent.status).toBe('OPEN');
    const other = await send(db, 'guardian', 'PERSONAL');
    const { service } = build(db.prisma, callers['admin']);
    await expect(service.apply(sent.id)).resolves.toMatchObject({ status: 'APPLIED' });
    await expect(service.reject(other.id, 'No')).resolves.toMatchObject({ status: 'REJECTED' });
    expect(db.store.s.households['h1'].address).toBe('Calle 10');
    expect(db.store.s.notifications).toEqual([]);
    expect(error).toHaveBeenCalledTimes(4);
    error.mockRestore();
  });
});

describe('reviewableSections', () => {
  it.each([
    [{ role: 'ORG_ADMIN' }, 4],
    [{ role: 'SYSADMIN' }, 4],
    [{ role: 'Secretaría', permissions: [Perm.MANAGE_STUDENTS] }, 1],
    [{ role: 'Enfermería', permissions: [Perm.VIEW_STUDENT_HEALTH, Perm.MANAGE_STUDENTS] }, 2],
    [{ role: 'Auxiliar', permissions: [Perm.VIEW_STUDENTS] }, 0],
    [{ role: 'TEACHER', permissions: [Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH] }, 0],
    [{ role: 'PARENT', permissions: [Perm.MANAGE_STUDENTS] }, 0],
    [{ role: 'STUDENT', permissions: [Perm.VIEW_STUDENT_HEALTH] }, 0],
  ])('%j reviews %i sections', (user, count) => {
    expect(reviewableSections(user as never)).toHaveLength(count);
  });
});
