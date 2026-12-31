import { errorText } from '@/auth/errors';
import { NotFoundException } from '@nestjs/common';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { DEFAULT_INBOX_CATEGORIES, InboxCategoriesService } from './inbox-categories.service';

/** COM-004-S06, FR .16, BR .13: school S1 (org-1). Sofía (u-staff) handles it. */
const user = (userId: string, role: string, organizationId = 'org-1') => ({ userId, role, organizationId }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const staff = user('u-staff', 'STAFF');
const foreignAdmin = user('u-admin2', 'ORG_ADMIN', 'org-2');

type Row = {
  id: string;
  schoolId: string;
  name: string;
  position: number;
  active: boolean;
  defaultAssigneeUserId: string | null;
};

function setup(opts: { seeded?: boolean; used?: string[]; language?: string } = {}) {
  let rows: Row[] = [];
  let n = 0;
  const add = (name: string, position: number, extra: Partial<Row> = {}) =>
    rows.push({ id: `K${++n}`, schoolId: 'S1', name, position, active: true, defaultAssigneeUserId: null, ...extra });
  if (opts.seeded !== false) DEFAULT_INBOX_CATEGORIES.es.forEach((name, i) => add(name, i));
  const sorted = () => [...rows].sort((a, b) => a.position - b.position);
  const prisma = {
    school: {
      count: jest.fn(async ({ where }) => (where.id === 'S1' && where.organizationId === 'org-1' ? 1 : 0)),
      findUnique: jest.fn(async () => ({ organization: { defaultLanguage: opts.language ?? 'es' } })),
    },
    schoolInboxCategory: {
      count: jest.fn(
        async ({ where }) =>
          rows.filter(
            (r) =>
              r.schoolId === where.schoolId &&
              (where.active === undefined || r.active === where.active) &&
              (!where.id?.not || r.id !== where.id.not) &&
              (!where.name || r.name.toLowerCase() === where.name.equals.toLowerCase()),
          ).length,
      ),
      createMany: jest.fn(async ({ data }) => data.forEach((d: Row) => add(d.name, d.position))),
      create: jest.fn(async ({ data }) =>
        add(data.name, data.position, { defaultAssigneeUserId: data.defaultAssigneeUserId }),
      ),
      findMany: jest.fn(async ({ select }) =>
        sorted().map((r) =>
          select
            ? { id: r.id }
            : {
                ...r,
                defaultAssignee: r.defaultAssigneeUserId
                  ? { id: r.defaultAssigneeUserId, name: r.defaultAssigneeUserId, firstName: '', lastName: '' }
                  : null,
                _count: { conversations: (opts.used ?? []).includes(r.id) ? 1 : 0 },
              },
        ),
      ),
      findFirst: jest.fn(async ({ where, orderBy }) =>
        orderBy
          ? (sorted().reverse()[0] ?? null)
          : (rows.find((r) => r.id === where.id && r.schoolId === where.schoolId) ?? null),
      ),
      update: jest.fn(async ({ where, data }) => Object.assign(rows.find((r) => r.id === where.id) as Row, data)),
      delete: jest.fn(async ({ where }) => {
        rows = rows.filter((r) => r.id !== where.id);
      }),
    },
    schoolInboxHandler: {
      count: jest.fn(async ({ where }) => (where.schoolId === 'S1' && where.userId === 'u-staff' ? 1 : 0)),
    },
    directConversation: { count: jest.fn(async ({ where }) => ((opts.used ?? []).includes(where.categoryId) ? 1 : 0)) },
    $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return { service: new InboxCategoriesService(prisma as never), prisma, rows: () => sorted() };
}

describe('InboxCategoriesService (COM-004-S06)', () => {
  it("creates the five defaults the first time a school's categories are needed @FR-COM-004.16", async () => {
    const { service, prisma } = setup({ seeded: false });
    const list = await service.list(admin, 'S1');
    expect(list.map((c) => c.name)).toEqual(DEFAULT_INBOX_CATEGORIES.es);
    expect(list.every((c) => c.active && !c.defaultAssignee)).toBe(true);
    await service.list(admin, 'S1');
    expect(prisma.schoolInboxCategory.createMany).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['es', ['Pagos y estado de cuenta', 'Matrícula y documentos', 'Horarios y calendario', 'Transporte', 'Otros']],
    ['en', ['Payments and account statement', 'Enrollment and documents', 'Schedules and calendar', 'Transportation', 'Other']],
  ])("writes the defaults in the organization's default language, %s @BR-LOC-001.4", async (language, names) => {
    const { service } = setup({ seeded: false, language });
    expect((await service.list(admin, 'S1')).map((c) => c.name)).toEqual(names);
  });

  it('leaves existing categories as they are when the language is another @BR-LOC-001.4', async () => {
    const { service, prisma } = setup({ language: 'en' });
    expect((await service.list(admin, 'S1')).map((c) => c.name)).toEqual(DEFAULT_INBOX_CATEGORIES.es);
    expect(prisma.schoolInboxCategory.createMany).not.toHaveBeenCalled();
  });

  it('adds a category at the end, with an optional default assignee among the handlers @FR-COM-004.16 @BR-COM-004.13', async () => {
    const { service } = setup();
    const list = await service.create(admin, 'S1', { name: ' Uniformes ', defaultAssigneeUserId: 'u-staff' });
    expect(list[list.length - 1]).toMatchObject({ name: 'Uniformes', defaultAssignee: { id: 'u-staff' } });
    await expect(service.create(admin, 'S1', { name: 'uniformes' })).rejects.toMatchObject({ status: 409, message: errorText('communication.categoryNameTaken') });
    await expect(service.create(admin, 'S1', { name: '   ' })).rejects.toMatchObject({ status: 400, message: errorText('communication.categoryNameLength', { min: 1, max: 40 }) });
    await expect(service.create(admin, 'S1', { name: 'x'.repeat(41) })).rejects.toMatchObject({ status: 400, message: errorText('communication.categoryNameLength', { min: 1, max: 40 }) });
    await expect(service.create(admin, 'S1', { name: 'Becas', defaultAssigneeUserId: 'u-teacher' })).rejects.toMatchObject({ status: 400, message: errorText('communication.notSchoolHandler') });
  });

  it('renames, moves, sets and clears the default assignee @FR-COM-004.16', async () => {
    const { service, rows } = setup();
    await service.update(admin, 'S1', 'K4', {
      name: 'Transporte escolar',
      move: 'UP',
      defaultAssigneeUserId: 'u-staff',
    });
    expect(rows().map((r) => r.name)).toEqual([
      'Pagos y estado de cuenta',
      'Matrícula y documentos',
      'Transporte escolar',
      'Horarios y calendario',
      'Otros',
    ]);
    expect(rows().map((r) => r.position)).toEqual([0, 1, 2, 3, 4]);
    await service.update(admin, 'S1', 'K4', { defaultAssigneeUserId: null });
    expect(rows()[2].defaultAssigneeUserId).toBeNull();
    // The first can't go up; nothing changes.
    await service.update(admin, 'S1', 'K1', { move: 'UP' });
    expect(rows()[0].id).toBe('K1');
  });

  it('deactivates but never the last active one @BR-COM-004.13', async () => {
    const { service, rows } = setup();
    for (const id of ['K1', 'K2', 'K3', 'K4']) await service.update(admin, 'S1', id, { active: false });
    await expect(service.update(admin, 'S1', 'K5', { active: false })).rejects.toMatchObject({ status: 400, message: errorText('communication.lastActiveCategory') });
    expect(
      rows()
        .filter((r) => r.active)
        .map((r) => r.id),
    ).toEqual(['K5']);
  });

  it('deletes only unused categories @BR-COM-004.13', async () => {
    const { service, rows } = setup({ used: ['K1'] });
    await expect(service.remove(admin, 'S1', 'K1')).rejects.toMatchObject({ status: 409, message: errorText('communication.categoryInUse') });
    await service.remove(admin, 'S1', 'K2');
    expect(rows().map((r) => r.id)).toEqual(['K1', 'K3', 'K4', 'K5']);
  });

  it('is for the school admins only @FR-COM-004.16', async () => {
    const { service } = setup();
    await expect(service.list(staff, 'S1')).rejects.toMatchObject({ status: 403, message: errorText('communication.schoolAdminsOnly') });
    await expect(service.create(foreignAdmin, 'S1', { name: 'X' })).rejects.toMatchObject({ status: 404, message: errorText('access.schoolNotFound') });
    await expect(service.update(admin, 'S1', 'nope', { active: false })).rejects.toThrow(NotFoundException);
  });
});
