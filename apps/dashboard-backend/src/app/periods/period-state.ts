import { AuthUserContext } from '@/auth';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@generated/prisma';
import { isAdminUser } from '../grades/admin-role';
import { addDays, schoolLocalTime, utcDate } from '../home/home-time';
import { PrismaService } from '../prisma.service';
import { PERIOD_NOT_FOR_SCHOOL } from './school-periods';

/**
 * The state of a period for one school (ASM-002, BR-ASM-002.1).
 * - `OPEN` *Abierto*: today is on or before `endDate` + the school's grace days.
 * - `IN_REVIEW` *En revisión*: after that, only the administration may change grades.
 * - `CLOSED` *Cerrado*: the school closed it (a `SchoolPeriodClosure` row); nobody changes grades.
 */
export type PeriodState = 'OPEN' | 'IN_REVIEW' | 'CLOSED';

/** Default `School.gradeGraceDays` (BR-ASM-002.1). */
export const DEFAULT_GRACE_DAYS = 5;

type Db = PrismaService | Prisma.TransactionClient;

const ymd = (date: Date | string): string => (typeof date === 'string' ? date.slice(0, 10) : date.toISOString().slice(0, 10));

/** BR-ASM-002.2: 409 shown to non-admins writing grades of a period that is not open. */
export const periodLockedMessage = (periodName: string) =>
  `El periodo ${periodName} ya no admite cambios. Pide a la administración que lo modifique.`;

/** BR-ASM-002.3: 409 for everyone, admins included, writing grades of a closed period. */
export const periodClosedMessage = (periodName: string) => `El periodo ${periodName} está cerrado`;

/** The last day (`YYYY-MM-DD`) a teacher may grade the period: its end date plus the grace days. */
export function gradeDeadline(period: { endDate: Date | string }, graceDays: number): string {
  return addDays(ymd(period.endDate), graceDays);
}

/**
 * `today` is the school's calendar date (`YYYY-MM-DD`, in its timezone). A `closure` (the school's
 * `SchoolPeriodClosure` row for the period) wins over the dates.
 */
export function periodState(
  period: { endDate: Date | string },
  graceDays: number,
  today: string,
  closure?: object | null,
): PeriodState {
  if (closure) return 'CLOSED';
  return utcDate(today).getTime() <= utcDate(gradeDeadline(period, graceDays)).getTime() ? 'OPEN' : 'IN_REVIEW';
}

/** Whether `user` may change grades of a period in `state`: nobody when closed, admins when in review, others only while open. */
export function canWriteGrades(user: AuthUserContext | undefined, state: PeriodState): boolean {
  if (state === 'CLOSED') return false;
  return state === 'OPEN' || isAdminUser(user);
}

/**
 * BR-ASM-002.2 / .3: 409 unless the caller may change grades of this period today, in the school's
 * timezone; a closed period refuses everyone. Run it after the access check (403 wins) and before any write.
 */
export async function assertPeriodWritable(
  prisma: Db,
  user: AuthUserContext | undefined,
  periodId: string,
  schoolId: string,
  now: Date = new Date(),
): Promise<void> {
  const [period, school, closure] = await Promise.all([
    prisma.period.findUnique({ where: { id: periodId }, select: { name: true, endDate: true } }),
    prisma.school.findUnique({ where: { id: schoolId }, select: { timezone: true, gradeGraceDays: true } }),
    prisma.schoolPeriodClosure.findUnique({ where: { schoolId_periodId: { schoolId, periodId } }, select: { id: true } }),
  ]);
  if (!period) throw new BadRequestException(PERIOD_NOT_FOR_SCHOOL);
  if (!school) throw new NotFoundException('Escuela no encontrada');
  const today = schoolLocalTime(now, school.timezone).date;
  const state = periodState(period, school.gradeGraceDays, today, closure);
  if (state === 'CLOSED') throw new ConflictException(periodClosedMessage(period.name));
  if (!canWriteGrades(user, state)) throw new ConflictException(periodLockedMessage(period.name));
}
