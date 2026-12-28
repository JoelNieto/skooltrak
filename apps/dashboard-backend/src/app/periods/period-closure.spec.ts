import { BadRequestException, ConflictException, ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';

// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse; serve the
// guards, decorators and Perm enum from source (as academic-setup-access.spec.ts does).
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { Perm, PERMISSIONS_KEY, PermissionsGuard } from '@/auth';
import { UpdateSchoolInput } from '../schools/dto/update-school.input';
import { SCHOOL_DENIED } from '../org-scope';
import { ReopenPeriodInput } from './dto/reopen-period.input';
import {
  CLOSE_CURRENT_YEAR_ONLY,
  GRACE_DAYS_INVALID,
  periodAlreadyClosedMessage,
  periodNotClosedMessage,
  periodNotEndedMessage,
  REOPEN_REASON_INVALID,
} from './period-closure';
import { PeriodsController } from './periods.controller';
import { PeriodsService } from './periods.service';

/** ASM-002-S02 — closing and reopening a period (FR-ASM-002.4, .5, .7, .8; BR-ASM-002.3, .8, .13). */

const d = (day: string) => new Date(`${day}T12:00:00.000Z`);

// SCH1 (org-1, Panama, 2026, 5 grace days): P1 ended 2026-05-31, P2 runs to 2026-09-30, OLD is 2025.
// A global period of year 2026 is used by SCH1; own-OTHER belongs to another school.
const periods = [
  { id: 'P1', name: 'Trimestre 1', shortName: 'T1', year: 2026, startDate: d('2026-03-01'), endDate: d('2026-05-31'), schoolId: null },
  { id: 'P2', name: 'Trimestre 2', shortName: 'T2', year: 2026, startDate: d('2026-06-01'), endDate: d('2026-09-30'), schoolId: null },
  { id: 'OLD', name: 'Trimestre 3', shortName: 'T3', year: 2025, startDate: d('2025-09-01'), endDate: d('2025-11-30'), schoolId: null },
  { id: 'OTHER', name: 'Propio', shortName: 'P', year: 2026, startDate: d('2026-03-01'), endDate: d('2026-05-31'), schoolId: 'SCH9' },
];
const users = new Map([
  ['u-admin', { id: 'u-admin', firstName: 'Ada', lastName: 'Lovelace' }],
  ['u-custom', { id: 'u-custom', firstName: 'Rosa', lastName: 'Gil' }],
]);

interface Closure { id: string; schoolId: string; periodId: string; closedAt: Date; closedById: string | null }
interface Event { id: string; schoolId: string; periodId: string; action: 'CLOSE' | 'REOPEN'; reason: string | null; byId: string | null; createdAt: Date }

function setup(now = new Date('2026-06-15T15:00:00Z'), closed: string[] = []) {
  let seq = 0;
  let clock = now;
  const closures: Closure[] = closed.map((periodId) => ({
    id: `c-${periodId}`,
    schoolId: 'SCH1',
    periodId,
    closedAt: new Date('2026-06-10T15:00:00Z'),
    closedById: 'u-admin',
  }));
  const events: Event[] = [];
  const match = (r: Record<string, unknown>, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (k === 'OR') return (v as Record<string, unknown>[]).some((w) => match(r, w));
      if (k === 'schoolId_periodId') return r['schoolId'] === (v as Closure).schoolId && r['periodId'] === (v as Closure).periodId;
      if (v && typeof v === 'object' && 'in' in v) return (v as { in: unknown[] }).in.includes(r[k]);
      return r[k] === v;
    });

  const writes = (target: { closures: Closure[]; events: Event[] }) => ({
    schoolPeriodClosure: {
      findUnique: jest.fn(async ({ where }) => target.closures.find((c) => match(c as never, where)) ?? null),
      findMany: jest.fn(async ({ where }) =>
        target.closures
          .filter((c) => match(c as never, where))
          .map((c) => ({ ...c, closedBy: c.closedById ? users.get(c.closedById) ?? null : null })),
      ),
      create: jest.fn(async ({ data }) => {
        const row = { id: `c${++seq}`, closedAt: clock, ...data };
        target.closures.push(row);
        return row;
      }),
      deleteMany: jest.fn(async ({ where }) => {
        const gone = target.closures.filter((c) => match(c as never, where));
        target.closures.splice(0, target.closures.length, ...target.closures.filter((c) => !gone.includes(c)));
        return { count: gone.length };
      }),
    },
    periodClosureEvent: {
      create: jest.fn(async ({ data }) => {
        const row = { id: `e${++seq}`, reason: null, createdAt: new Date(clock.getTime() + seq), ...data };
        target.events.push(row);
        return row;
      }),
      findMany: jest.fn(async ({ where }) =>
        target.events
          .filter((e) => match(e as never, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
          .map((e) => ({ ...e, by: e.byId ? users.get(e.byId) ?? null : null })),
      ),
    },
  });
  const live = writes({ closures, events });
  const prisma = {
    ...live,
    period: {
      findUnique: jest.fn(async ({ where }) => periods.find((p) => p.id === where.id) ?? null),
      findMany: jest.fn(async ({ where }) =>
        periods.filter((p) => (where.year === undefined || p.year === where.year) && match(p as never, { OR: where.OR })),
      ),
      count: jest.fn(async ({ where }) => periods.filter((p) => match(p as never, where)).length),
    },
    school: {
      findUnique: jest.fn(async () => ({ currentYear: 2026, timezone: 'America/Panama', gradeGraceDays: 5 })),
    },
    grade: { groupBy: jest.fn(async () => []) },
    habitEvaluation: { groupBy: jest.fn(async () => []) },
    // A transaction writes to a copy and commits it only when the callback resolves.
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const staged = { closures: closures.map((c) => ({ ...c })), events: [...events] };
      const result = await fn({ ...writes(staged), tx: true });
      closures.splice(0, closures.length, ...staged.closures);
      events.splice(0, events.length, ...staged.events);
      return result;
    }),
  };
  const service = new PeriodsService(prisma as never, { now: () => clock });
  return { service, prisma, closures, events, at: (next: Date) => (clock = next) };
}

const refused = (message: string) => expect.objectContaining({ message });

describe('PeriodsService.close (FR-ASM-002.7)', () => {
  it('closes an ended period of the current year: the closure row and the CLOSE event in one transaction @BR-ASM-002.3', async () => {
    const { service, prisma, closures, events } = setup();
    const view = await service.close('SCH1', 'P1', 'u-admin');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(closures).toHaveLength(1);
    expect(closures[0]).toMatchObject({ schoolId: 'SCH1', periodId: 'P1', closedById: 'u-admin' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ schoolId: 'SCH1', periodId: 'P1', action: 'CLOSE', byId: 'u-admin' });
    expect(view).toMatchObject({
      id: 'P1',
      state: 'CLOSED',
      gradeDeadline: '2026-06-05',
      closedBy: { id: 'u-admin', name: 'Ada Lovelace' },
    });
    expect(view.closedAt).toEqual(expect.any(String));
  });

  it('allows closing during the grace days, which ends the teachers’ grace early', async () => {
    const { service } = setup(new Date('2026-06-02T15:00:00Z'));
    expect((await service.close('SCH1', 'P1', 'u-admin')).state).toBe('CLOSED');
  });

  it('answers 409 "El periodo … aún no ha terminado" while it has not ended, in the school timezone @BR-ASM-002.3', async () => {
    const { service, closures, events, at } = setup();
    const error = await service.close('SCH1', 'P2', 'u-admin').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('El periodo Trimestre 2 aún no ha terminado');
    expect(periodNotEndedMessage('Trimestre 2')).toBe('El periodo Trimestre 2 aún no ha terminado');
    // The last day itself: 2026-05-31 23:59 in Panama is already June 1 in UTC.
    at(new Date('2026-06-01T04:59:00Z'));
    await expect(service.close('SCH1', 'P1', 'u-admin')).rejects.toEqual(refused(periodNotEndedMessage('Trimestre 1')));
    at(new Date('2026-06-01T05:00:00Z'));
    await expect(service.close('SCH1', 'P1', 'u-admin')).resolves.toMatchObject({ state: 'CLOSED' });
    expect(closures).toHaveLength(1);
    expect(events).toHaveLength(1);
  });

  it('answers 400 for a period of another year', async () => {
    const { service, closures } = setup();
    const error = await service.close('SCH1', 'OLD', 'u-admin').catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toBe('Solo se pueden cerrar periodos del año escolar actual');
    expect(CLOSE_CURRENT_YEAR_ONLY).toBe('Solo se pueden cerrar periodos del año escolar actual');
    expect(closures).toEqual([]);
  });

  it('answers 409 "El periodo … ya está cerrado" and writes no second event', async () => {
    const { service, events } = setup(undefined, ['P1']);
    const error = await service.close('SCH1', 'P1', 'u-admin').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('El periodo Trimestre 1 ya está cerrado');
    expect(periodAlreadyClosedMessage('Trimestre 1')).toBe('El periodo Trimestre 1 ya está cerrado');
    expect(events).toEqual([]);
  });

  it('answers 400 for a period the school does not use @BR-ASM-002.13', async () => {
    const { service } = setup();
    await expect(service.close('SCH1', 'OTHER', 'u-admin')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.close('SCH1', 'nope', 'u-admin')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('writes neither row when the event fails', async () => {
    const { service, prisma, closures } = setup();
    const original = prisma.$transaction.getMockImplementation() as (fn: (tx: never) => Promise<unknown>) => Promise<unknown>;
    prisma.$transaction.mockImplementation((fn) =>
      original(async (tx: never) => {
        (tx as { periodClosureEvent: { create: jest.Mock } }).periodClosureEvent.create = jest.fn().mockRejectedValue(new Error('boom'));
        return fn(tx);
      }),
    );
    await expect(service.close('SCH1', 'P1', 'u-admin')).rejects.toThrow('boom');
    expect(closures).toEqual([]);
  });
});

describe('PeriodsService.reopen (FR-ASM-002.8)', () => {
  it('deletes the closure and writes a REOPEN event with the reason, in one transaction @BR-ASM-002.8', async () => {
    const { service, prisma, closures, events } = setup(undefined, ['P1']);
    const view = await service.reopen('SCH1', 'P1', '  Corrección de nota de Ana  ', 'u-admin');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(closures).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'REOPEN', reason: 'Corrección de nota de Ana', byId: 'u-admin' });
    // 2026-06-15: past the 2026-06-05 deadline, so En revisión again.
    expect(view).toMatchObject({ state: 'IN_REVIEW', closedAt: null, closedBy: null });
  });

  it('is Abierto again when the grace deadline is still ahead', async () => {
    const { service } = setup(new Date('2026-06-03T15:00:00Z'), ['P1']);
    expect((await service.reopen('SCH1', 'P1', 'Corrección', 'u-admin')).state).toBe('OPEN');
  });

  it('answers 400 for a reason that is too short, too long or blank, and changes nothing', async () => {
    const { service, closures, events } = setup(undefined, ['P1']);
    for (const reason of ['ok', '   ', '  ab  ', 'x'.repeat(301), undefined as never]) {
      const error = await service.reopen('SCH1', 'P1', reason, 'u-admin').catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.message).toBe('Indica el motivo (entre 3 y 300 caracteres)');
    }
    expect(closures).toHaveLength(1);
    expect(events).toEqual([]);
    await expect(service.reopen('SCH1', 'P1', 'x'.repeat(300), 'u-admin')).resolves.toBeDefined();
  });

  it('answers 409 "El periodo … no está cerrado" for a period that is not closed', async () => {
    const { service, events } = setup();
    const error = await service.reopen('SCH1', 'P1', 'Corrección', 'u-admin').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('El periodo Trimestre 1 no está cerrado');
    expect(periodNotClosedMessage('Trimestre 1')).toBe('El periodo Trimestre 1 no está cerrado');
    expect(events).toEqual([]);
  });

  it('answers 400 for a period the school does not use', async () => {
    const { service } = setup(undefined, ['P1']);
    await expect(service.reopen('SCH1', 'OTHER', 'Corrección', 'u-admin')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('PeriodsService.history (FR-ASM-002.8)', () => {
  it('lists the closes and reopens newest first with who, when and the reason', async () => {
    const { service } = setup();
    await service.close('SCH1', 'P1', 'u-admin');
    await service.reopen('SCH1', 'P1', 'Corrección de nota de Ana', 'u-custom');
    await service.close('SCH1', 'P1', 'u-admin');
    const history = await service.history('SCH1', 'P1');
    expect(history.map((e) => [e.action, e.reason, e.by?.name])).toEqual([
      ['CLOSE', null, 'Ada Lovelace'],
      ['REOPEN', 'Corrección de nota de Ana', 'Rosa Gil'],
      ['CLOSE', null, 'Ada Lovelace'],
    ]);
    expect(history[0]).toEqual({ id: expect.any(String), action: 'CLOSE', reason: null, at: expect.any(String), by: { id: 'u-admin', name: 'Ada Lovelace' } });
  });

  it('is empty for a period never closed, and 400 for a period the school does not use', async () => {
    const { service } = setup();
    expect(await service.history('SCH1', 'P2')).toEqual([]);
    await expect(service.history('SCH1', 'OTHER')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('PeriodsService.schoolYear (FR-ASM-002.5)', () => {
  it('adds state, gradeDeadline, closedAt and closedBy per period', async () => {
    const { service } = setup(new Date('2026-06-15T15:00:00Z'), ['P1']);
    const { periods: list } = await service.schoolYear('SCH1', 2026);
    expect(list.map((p) => [p.id, p.state, p.gradeDeadline, p.closedBy?.name ?? null])).toEqual([
      ['P1', 'CLOSED', '2026-06-05', 'Ada Lovelace'],
      ['P2', 'OPEN', '2026-10-05', null],
    ]);
    expect(list[0].closedAt).toBe('2026-06-10T15:00:00.000Z');
    expect(list[1].closedAt).toBeNull();
  });

  it('shows En revisión for an ended period past its grace days and Abierto for one in progress @FR-ASM-002.5', async () => {
    // P1 ended 2026-05-31; 10 days later is 2026-06-10, past the 5 grace days.
    const { service } = setup(new Date('2026-06-10T15:00:00Z'));
    const { periods: list } = await service.schoolYear('SCH1', 2026);
    expect(list.map((p) => [p.id, p.state])).toEqual([['P1', 'IN_REVIEW'], ['P2', 'OPEN']]);
  });
});

describe('PeriodsController, closing is guarded (BR-ASM-002.13)', () => {
  const school = (id: string) => ({ id, organizationId: id === 'SCH1' ? 'org-1' : 'org-2' });
  const prisma = { school: { findUnique: async ({ where }: { where: { id: string } }) => school(where.id) } };
  const req = (userId: string, role: string, organizationId = 'org-1', permissions: string[] = []) =>
    ({ user: { userId, role, organizationId, permissions } }) as never;

  function build() {
    const service = {
      close: jest.fn(async () => ({})),
      reopen: jest.fn(async () => ({})),
      history: jest.fn(async () => []),
    };
    return { service, controller: new PeriodsController(service as never, prisma as never) };
  }

  /** What the global PermissionsGuard decides for a handler of the controller. */
  function guard(handler: (...args: never[]) => unknown, request: unknown): boolean {
    const context = {
      getType: () => 'http',
      getHandler: () => handler,
      getClass: () => PeriodsController,
      switchToHttp: () => ({ getRequest: () => request }),
    };
    return new PermissionsGuard(new Reflector()).canActivate(context as never);
  }

  it('needs CLOSE_PERIODS on close, reopen and history', () => {
    const { controller } = build();
    for (const handler of [controller.close, controller.reopen, controller.history]) {
      expect(Reflect.getMetadata(PERMISSIONS_KEY, handler)).toEqual([Perm.CLOSE_PERIODS]);
    }
  });

  it('refuses a teacher with 403, and lets a custom role holding CLOSE_PERIODS through', () => {
    const { controller } = build();
    const teacher = req('u-teacher', 'TEACHER', 'org-1', [Perm.MANAGE_GRADES, Perm.VIEW_PERIODS]);
    const custom = req('u-custom', 'REGISTRAR', 'org-1', [Perm.CLOSE_PERIODS]);
    const withoutIt = req('u-other', 'REGISTRAR', 'org-1', [Perm.MANAGE_PERIODS]);
    for (const handler of [controller.close, controller.reopen, controller.history]) {
      expect(() => guard(handler as never, teacher)).toThrow(ForbiddenException);
      expect(() => guard(handler as never, withoutIt)).toThrow(ForbiddenException);
      expect(guard(handler as never, custom)).toBe(true);
      expect(guard(handler as never, req('u-admin', 'ORG_ADMIN'))).toBe(true);
    }
  });

  it("answers 403 to another organization's admin and never reaches the service", async () => {
    const { controller, service } = build();
    const other = req('u-admin9', 'ORG_ADMIN', 'org-2');
    await expect(controller.close(other, 'SCH1', 'P1')).rejects.toThrow(new ForbiddenException(SCHOOL_DENIED));
    await expect(controller.reopen(other, 'SCH1', 'P1', { reason: 'Corrección' })).rejects.toThrow(ForbiddenException);
    await expect(controller.history(other, 'SCH1', 'P1')).rejects.toThrow(ForbiddenException);
    expect(service.close).not.toHaveBeenCalled();
    expect(service.reopen).not.toHaveBeenCalled();
    expect(service.history).not.toHaveBeenCalled();
  });

  it('passes the caller to the service for a custom role of the organization', async () => {
    const { controller, service } = build();
    const custom = req('u-custom', 'REGISTRAR', 'org-1', [Perm.CLOSE_PERIODS]);
    await controller.close(custom, 'SCH1', 'P1');
    await controller.reopen(custom, 'SCH1', 'P1', { reason: 'Corrección' });
    await controller.history(custom, 'SCH1', 'P1');
    expect(service.close).toHaveBeenCalledWith('SCH1', 'P1', 'u-custom');
    expect(service.reopen).toHaveBeenCalledWith('SCH1', 'P1', 'Corrección', 'u-custom');
    expect(service.history).toHaveBeenCalledWith('SCH1', 'P1');
  });
});

describe('DTO validation (global ValidationPipe)', () => {
  const pipe = new ValidationPipe({ transform: true });
  const reopen = (body: unknown) => pipe.transform(body, { type: 'body', metatype: ReopenPeriodInput });
  const school = (body: unknown) => pipe.transform(body, { type: 'body', metatype: UpdateSchoolInput });

  it('trims the reopen reason and answers 400 outside 3–300 characters @FR-ASM-002.8', async () => {
    await expect(reopen({ reason: '  Corrección de nota de Ana ' })).resolves.toMatchObject({ reason: 'Corrección de nota de Ana' });
    for (const body of [{ reason: 'ok' }, { reason: '   ' }, { reason: 'x'.repeat(301) }, {}, { reason: 7 }]) {
      const error = await reopen(body).catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(error.getResponse())).toContain(REOPEN_REASON_INVALID);
    }
    await expect(reopen({ reason: 'x'.repeat(300) })).resolves.toBeDefined();
  });

  it('accepts gradeGraceDays 0–60 and answers 400 "Los días deben estar entre 0 y 60" otherwise @FR-ASM-002.4', async () => {
    for (const gradeGraceDays of [0, 5, 60]) {
      await expect(school({ id: 'S', gradeGraceDays })).resolves.toMatchObject({ gradeGraceDays });
    }
    await expect(school({ id: 'S' })).resolves.toBeDefined();
    for (const gradeGraceDays of [-1, 61, 2.5, '5x', 'abc']) {
      const error = await school({ id: 'S', gradeGraceDays }).catch((e) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(error.getResponse())).toContain(GRACE_DAYS_INVALID);
    }
    expect(GRACE_DAYS_INVALID).toBe('Los días deben estar entre 0 y 60');
    expect(plainToInstance(UpdateSchoolInput, { id: 'S' }).gradeGraceDays).toBeUndefined();
  });
});
