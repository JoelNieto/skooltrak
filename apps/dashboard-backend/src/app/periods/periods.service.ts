import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@generated/prisma';
import { CLOCK, Clock, schoolLocalTime, systemClock } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { CreatePeriodInput } from './dto/create-period.input';
import { CreateSchoolPeriodInput, UpdateSchoolPeriodInput } from './dto/school-period.input';
import { UpdatePeriodInput } from './dto/update-period.input';
import { PeriodClosureEventView } from './entities/period-closure.entity';
import { SchoolPeriod, SchoolPeriodsYear } from './entities/school-period.entity';
import {
  CLOSE_CURRENT_YEAR_ONLY,
  periodAlreadyClosedMessage,
  periodNotClosedMessage,
  periodNotEndedMessage,
  validReopenReason,
} from './period-closure';
import { gradeDeadline, periodState } from './period-state';
import {
  assertNoOverlap,
  assertPeriodDates,
  assertPeriodForSchool,
  loadSchoolPeriods,
  usesCustomPeriods,
} from './school-periods';
import { pickFields, requireText } from '@/auth/pick-fields';

export const PERIOD_NOT_FOUND = 'Periodo no encontrado';
export const PERIOD_NAME_REQUIRED = 'El nombre del periodo es obligatorio';
export const PERIODS_ALREADY_CUSTOM = 'El colegio ya usa periodos propios este año';
export const PERIOD_IN_USE = 'El periodo tiene calificaciones o evaluaciones de hábitos; no se puede eliminar';
export const RESTORE_IN_USE =
  'Hay calificaciones en los periodos propios y no coinciden uno a uno con los globales; no se puede volver a los globales';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;
type PeriodStatus = Pick<SchoolPeriod, 'state' | 'gradeDeadline' | 'closedAt' | 'closedBy'>;

const fullName = (u: { firstName: string | null; lastName: string | null }) =>
  [u.firstName, u.lastName].filter(Boolean).join(' ');
const ymd = (date: Date) => date.toISOString().slice(0, 10);

/** What a global period's form sends; the school is never one of them. */
const PERIOD_FIELDS = ['name', 'shortName', 'year', 'startDate', 'endDate'] as const;
const PERIOD_DATES = ['startDate', 'endDate'] as const;

const ownSelect = { id: true, year: true, name: true, shortName: true, startDate: true, endDate: true } as const;

@Injectable()
export class PeriodsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  create(createPeriodInput: CreatePeriodInput) {
    return this.prisma.period.create({
      data: { ...pickFields(createPeriodInput, PERIOD_FIELDS, PERIOD_DATES), schoolId: null },
    });
  }

  /** All global periods; with `schoolId`, the periods that school uses each year. */
  findAll(schoolId?: string) {
    return loadSchoolPeriods(this.prisma, schoolId);
  }

  /** The global periods of `year`; with `schoolId`, the ones that school uses. */
  findManyByYear(year: number, schoolId?: string) {
    return loadSchoolPeriods(this.prisma, schoolId, year);
  }

  findOne(id: string) {
    return this.prisma.period.findUnique({
      where: { id },
    });
  }

  update(id: string, updatePeriodInput: UpdatePeriodInput) {
    return this.prisma.period.update({
      where: { id: requireText(id, 'id') },
      data: pickFields(updatePeriodInput, PERIOD_FIELDS, PERIOD_DATES),
    });
  }

  remove(id: string) {
    return this.prisma.period.delete({ where: { id } });
  }

  // ── A school's own periods ─────────────────────────────────────────────────────────────────

  /** The periods the school uses in `year`, with how much of its work each one holds. */
  async schoolYear(schoolId: string, year: number, db: Db = this.prisma): Promise<SchoolPeriodsYear> {
    const periods = await loadSchoolPeriods(db, schoolId, year);
    const ids = periods.map((p) => p.id);
    const [usage, status] = await Promise.all([this.usage(db, schoolId, ids), this.statuses(db, schoolId, periods)]);
    return {
      year,
      custom: periods.some((p) => p.custom),
      periods: periods.map((p) => ({ ...p, usage: usage.get(p.id) ?? 0, ...(status.get(p.id) as PeriodStatus) })),
    };
  }

  // ── Closing and reopening a period (ASM-002-S02) ───────────────────────────────────────────

  /**
   * FR-ASM-002.7: closes the period for the school. Only a period of the school's current year that
   * has ended (today, in the school's timezone, is after its end date) and is not already closed.
   * Writes the closure row and the `CLOSE` event in one transaction.
   */
  async close(schoolId: string, periodId: string, userId: string | undefined): Promise<SchoolPeriod> {
    await assertPeriodForSchool(this.prisma, periodId, schoolId);
    const { period, school } = await this.closureContext(schoolId, periodId);
    if (period.year !== school.currentYear) throw new BadRequestException(CLOSE_CURRENT_YEAR_ONLY);
    const today = schoolLocalTime(this.clock.now(), school.timezone).date;
    if (today <= ymd(period.endDate)) throw new ConflictException(periodNotEndedMessage(period.name));

    try {
      await this.prisma.$transaction(async (tx) => {
        if (await tx.schoolPeriodClosure.findUnique({ where: { schoolId_periodId: { schoolId, periodId } }, select: { id: true } })) {
          throw new ConflictException(periodAlreadyClosedMessage(period.name));
        }
        await tx.schoolPeriodClosure.create({ data: { schoolId, periodId, closedById: userId ?? null } });
        await tx.periodClosureEvent.create({ data: { schoolId, periodId, action: 'CLOSE', byId: userId ?? null } });
      });
    } catch (error) {
      // Two admins closing at once: the unique pair refuses the second.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(periodAlreadyClosedMessage(period.name));
      }
      throw error;
    }
    return this.periodView(schoolId, period.year, periodId);
  }

  /**
   * FR-ASM-002.8: reopens a closed period with a 3–300 character reason. Deletes the closure row and
   * writes the `REOPEN` event in one transaction; the state then follows the dates again.
   */
  async reopen(schoolId: string, periodId: string, reason: string, userId: string | undefined): Promise<SchoolPeriod> {
    const why = validReopenReason(reason);
    await assertPeriodForSchool(this.prisma, periodId, schoolId);
    const { period } = await this.closureContext(schoolId, periodId);

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.schoolPeriodClosure.deleteMany({ where: { schoolId, periodId } });
      if (!count) throw new ConflictException(periodNotClosedMessage(period.name));
      await tx.periodClosureEvent.create({ data: { schoolId, periodId, action: 'REOPEN', reason: why, byId: userId ?? null } });
    });
    return this.periodView(schoolId, period.year, periodId);
  }

  /** FR-ASM-002.8: the period's closes and reopens, newest first. */
  async history(schoolId: string, periodId: string): Promise<PeriodClosureEventView[]> {
    await assertPeriodForSchool(this.prisma, periodId, schoolId);
    const events = await this.prisma.periodClosureEvent.findMany({
      where: { schoolId, periodId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        action: true,
        reason: true,
        createdAt: true,
        by: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    return events.map((e) => ({
      id: e.id,
      action: e.action,
      reason: e.reason,
      at: e.createdAt.toISOString(),
      by: e.by ? { id: e.by.id, name: fullName(e.by) } : null,
    }));
  }

  private async closureContext(schoolId: string, periodId: string) {
    const [period, school] = await Promise.all([
      this.prisma.period.findUnique({ where: { id: periodId }, select: { name: true, year: true, endDate: true } }),
      this.prisma.school.findUnique({ where: { id: schoolId }, select: { currentYear: true, timezone: true } }),
    ]);
    if (!period) throw new NotFoundException(PERIOD_NOT_FOUND);
    if (!school) throw new NotFoundException('Escuela no encontrada');
    return { period, school };
  }

  private async periodView(schoolId: string, year: number, periodId: string): Promise<SchoolPeriod> {
    const view = (await this.schoolYear(schoolId, year)).periods.find((p) => p.id === periodId);
    if (!view) throw new NotFoundException(PERIOD_NOT_FOUND);
    return view;
  }

  /** Per period: its state for the school (BR-ASM-002.1), grade deadline and who closed it. */
  private async statuses(
    db: Db,
    schoolId: string,
    periods: Array<{ id: string; endDate: Date }>,
  ): Promise<Map<string, PeriodStatus>> {
    const result = new Map<string, PeriodStatus>();
    if (!periods.length) return result;
    const [school, closures] = await Promise.all([
      db.school.findUnique({ where: { id: schoolId }, select: { timezone: true, gradeGraceDays: true } }),
      db.schoolPeriodClosure.findMany({
        where: { schoolId, periodId: { in: periods.map((p) => p.id) } },
        select: { periodId: true, closedAt: true, closedBy: { select: { id: true, firstName: true, lastName: true } } },
      }),
    ]);
    if (!school) throw new NotFoundException('Escuela no encontrada');
    const today = schoolLocalTime(this.clock.now(), school.timezone).date;
    const closureOf = new Map(closures.map((c) => [c.periodId, c]));
    for (const p of periods) {
      const closure = closureOf.get(p.id);
      result.set(p.id, {
        state: periodState(p, school.gradeGraceDays, today, closure),
        gradeDeadline: gradeDeadline(p, school.gradeGraceDays),
        closedAt: closure?.closedAt.toISOString() ?? null,
        closedBy: closure?.closedBy ? { id: closure.closedBy.id, name: fullName(closure.closedBy) } : null,
      });
    }
    return result;
  }

  /**
   * Switches the school to its own periods for `year`: copies the global ones as a starting point
   * and moves the school's grades and habit evaluations onto the copies.
   */
  async customize(schoolId: string, year: number): Promise<SchoolPeriodsYear> {
    return this.prisma.$transaction(async (tx) => {
      if (await usesCustomPeriods(tx, schoolId, year)) throw new ConflictException(PERIODS_ALREADY_CUSTOM);
      await this.copyGlobals(tx, schoolId, year);
      return this.schoolYear(schoolId, year, tx);
    });
  }

  /**
   * Back to the global periods for `year`: deletes the school's own periods. Grades and habit
   * evaluations in them move to the global period in the same position, which requires as many own
   * periods as global ones; otherwise only allowed while the own periods hold nothing.
   */
  async restoreGlobal(schoolId: string, year: number): Promise<SchoolPeriodsYear> {
    return this.prisma.$transaction(async (tx) => {
      const own = await tx.period.findMany({ where: { schoolId, year }, select: ownSelect, orderBy: { startDate: 'asc' } });
      if (!own.length) return this.schoolYear(schoolId, year, tx);
      const globals = await tx.period.findMany({
        where: { schoolId: null, year },
        select: { id: true },
        orderBy: { startDate: 'asc' },
      });
      const usage = await this.usage(tx, schoolId, own.map((p) => p.id));
      const used = [...usage.values()].some((n) => n > 0);
      if (used) {
        if (own.length !== globals.length) throw new BadRequestException(RESTORE_IN_USE);
        for (const [i, p] of own.entries()) await this.movePeriodWork(tx, schoolId, p.id, globals[i].id);
      }
      await tx.period.deleteMany({ where: { schoolId, year } });
      return this.schoolYear(schoolId, year, tx);
    });
  }

  /** Adds one of the school's own periods (switching the year to own periods first if needed). */
  async createForSchool(schoolId: string, input: CreateSchoolPeriodInput): Promise<SchoolPeriod> {
    const year = Number(input.year);
    if (!Number.isInteger(year)) throw new BadRequestException('Año inválido');
    const name = input.name?.trim();
    if (!name) throw new BadRequestException(PERIOD_NAME_REQUIRED);
    assertPeriodDates(input.startDate, input.endDate);

    return this.prisma.$transaction(async (tx) => {
      if (!(await usesCustomPeriods(tx, schoolId, year))) await this.copyGlobals(tx, schoolId, year);
      const siblings = await tx.period.findMany({ where: { schoolId, year }, select: ownSelect });
      assertNoOverlap(input, siblings);
      const created = await tx.period.create({
        data: {
          schoolId,
          year,
          name,
          shortName: input.shortName?.trim() ?? '',
          startDate: input.startDate,
          endDate: input.endDate,
        },
        select: ownSelect,
      });
      const status = (await this.statuses(tx, schoolId, [created])).get(created.id) as PeriodStatus;
      return { ...created, custom: true, usage: 0, ...status };
    });
  }

  /** Edits one of the school's own periods. */
  async updateForSchool(schoolId: string, periodId: string, input: UpdateSchoolPeriodInput): Promise<SchoolPeriod> {
    const period = await this.ownPeriod(schoolId, periodId);
    const name = input.name === undefined ? period.name : input.name.trim();
    if (!name) throw new BadRequestException(PERIOD_NAME_REQUIRED);
    const next = {
      id: period.id,
      name,
      shortName: input.shortName === undefined ? period.shortName : input.shortName.trim(),
      startDate: input.startDate ?? period.startDate,
      endDate: input.endDate ?? period.endDate,
    };
    assertPeriodDates(next.startDate, next.endDate);
    const siblings = await this.prisma.period.findMany({ where: { schoolId, year: period.year }, select: ownSelect });
    assertNoOverlap(next, siblings);

    const { id, ...data } = next;
    const saved = await this.prisma.period.update({ where: { id }, data, select: ownSelect });
    const usage = await this.usage(this.prisma, schoolId, [id]);
    const status = (await this.statuses(this.prisma, schoolId, [saved])).get(id) as PeriodStatus;
    return { ...saved, custom: true, usage: usage.get(id) ?? 0, ...status };
  }

  /** Deletes one of the school's own periods while it holds no grades or habit evaluations. */
  async removeForSchool(schoolId: string, periodId: string): Promise<void> {
    const period = await this.ownPeriod(schoolId, periodId);
    const usage = await this.usage(this.prisma, schoolId, [period.id]);
    if (usage.get(period.id)) throw new BadRequestException(PERIOD_IN_USE);
    await this.prisma.period.delete({ where: { id: period.id } });
  }

  private async ownPeriod(schoolId: string, periodId: string) {
    const period = await this.prisma.period.findFirst({ where: { id: periodId, schoolId }, select: ownSelect });
    if (!period) throw new NotFoundException(PERIOD_NOT_FOUND);
    return period;
  }

  /** Copies the year's global periods into the school and moves its work onto the copies. */
  private async copyGlobals(tx: Tx, schoolId: string, year: number): Promise<void> {
    const globals = await tx.period.findMany({ where: { schoolId: null, year }, select: ownSelect });
    for (const g of globals) {
      const copy = await tx.period.create({
        data: { schoolId, year, name: g.name, shortName: g.shortName, startDate: g.startDate, endDate: g.endDate },
        select: { id: true },
      });
      await this.movePeriodWork(tx, schoolId, g.id, copy.id);
    }
  }

  /** Moves the school's grade columns and habit evaluations from one period to another. */
  private async movePeriodWork(tx: Tx, schoolId: string, from: string, to: string): Promise<void> {
    await tx.grade.updateMany({ where: { periodId: from, course: { schoolId } }, data: { periodId: to } });
    await tx.habitEvaluation.updateMany({
      where: { periodId: from, classGroup: { schoolId } },
      data: { periodId: to },
    });
  }

  /** Per period: the school's grade columns plus habit evaluations in it. */
  private async usage(db: Tx | PrismaService, schoolId: string, periodIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!periodIds.length) return counts;
    const [grades, habits] = await Promise.all([
      db.grade.groupBy({
        by: ['periodId'],
        where: { periodId: { in: periodIds }, course: { schoolId } },
        _count: { _all: true },
      }),
      db.habitEvaluation.groupBy({
        by: ['periodId'],
        where: { periodId: { in: periodIds }, classGroup: { schoolId } },
        _count: { _all: true },
      }),
    ]);
    for (const row of [...grades, ...habits]) counts.set(row.periodId, (counts.get(row.periodId) ?? 0) + row._count._all);
    return counts;
  }
}
