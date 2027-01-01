import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { apiError } from '@/auth/errors';
import {
  assertPeriodWritable,
  canWriteGrades,
  gradeDeadline,
  periodState,
} from './period-state';

/** ASM-002-S01 — period state and the shared write guard (BR-ASM-002.1, .2). */

const period = { endDate: new Date('2026-06-30T00:00:00.000Z') };

describe('periodState (BR-ASM-002.1)', () => {
  it('is open through the deadline day and in review the day after, with 5 grace days @FR-ASM-002.1 @FR-ASM-002.2', () => {
    expect(gradeDeadline(period, 5)).toBe('2026-07-05');
    expect(periodState(period, 5, '2026-06-30')).toBe('OPEN');
    expect(periodState(period, 5, '2026-07-05')).toBe('OPEN');
    expect(periodState(period, 5, '2026-07-06')).toBe('IN_REVIEW');
  });

  it('with no grace days, locks the day after the end date', () => {
    expect(gradeDeadline(period, 0)).toBe('2026-06-30');
    expect(periodState(period, 0, '2026-06-30')).toBe('OPEN');
    expect(periodState(period, 0, '2026-07-01')).toBe('IN_REVIEW');
  });

  it('counts the deadline across a month and a year end', () => {
    expect(gradeDeadline({ endDate: '2026-12-29' }, 5)).toBe('2027-01-03');
    expect(gradeDeadline({ endDate: new Date('2028-02-27T00:00:00.000Z') }, 2)).toBe('2028-02-29');
  });

  it('is open before the period ends', () => {
    expect(periodState(period, 5, '2026-01-01')).toBe('OPEN');
  });
});

describe('canWriteGrades (BR-ASM-002.2)', () => {
  it('lets admins and teachers write while open, only admins in review', () => {
    const teacher = { userId: 'u1', role: 'TEACHER', organizationId: 'o' } as never;
    for (const role of ['ORG_ADMIN', 'ADMIN', 'SYSADMIN']) {
      expect(canWriteGrades({ userId: 'u2', role, organizationId: 'o' } as never, 'IN_REVIEW')).toBe(true);
    }
    expect(canWriteGrades(teacher, 'OPEN')).toBe(true);
    expect(canWriteGrades(teacher, 'IN_REVIEW')).toBe(false);
    expect(canWriteGrades(undefined, 'IN_REVIEW')).toBe(false);
  });
});

describe('periodState with a closure (ASM-002-S02, BR-ASM-002.1)', () => {
  it('is CLOSED whatever the dates say, before the end and after the deadline @FR-ASM-002.7', () => {
    const closure = { closedAt: new Date() };
    expect(periodState(period, 5, '2026-01-01', closure)).toBe('CLOSED');
    expect(periodState(period, 5, '2026-07-06', closure)).toBe('CLOSED');
    expect(periodState(period, 5, '2026-07-06', null)).toBe('IN_REVIEW');
    expect(periodState(period, 5, '2026-07-06', undefined)).toBe('IN_REVIEW');
  });

  it('lets nobody write when CLOSED', () => {
    for (const role of ['ORG_ADMIN', 'ADMIN', 'SYSADMIN', 'TEACHER']) {
      expect(canWriteGrades({ userId: 'u', role, organizationId: 'o' } as never, 'CLOSED')).toBe(false);
    }
  });
});

describe('assertPeriodWritable', () => {
  const teacher = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1' } as never;
  const admin = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' } as never;
  const prisma = (
    school: object | null = { timezone: 'America/Panama', gradeGraceDays: 5 },
    found: object | null = { name: 'Trimestre 2', ...period },
    closure: object | null = null,
  ) =>
    ({
      period: { findUnique: jest.fn().mockResolvedValue(found) },
      school: { findUnique: jest.fn().mockResolvedValue(school) },
      schoolPeriodClosure: { findUnique: jest.fn().mockResolvedValue(closure) },
    }) as never;

  it('lets the teacher through on the deadline day in Panama @FR-ASM-002.1', async () => {
    // 2026-07-06T04:59Z is 23:59 of July 5 in Panama (UTC-5), though already July 6 in UTC.
    await expect(assertPeriodWritable(prisma(), teacher, 'P1', 'S1', new Date('2026-07-06T04:59:00Z'))).resolves.toBeUndefined();
  });

  it('answers 409 to the teacher from midnight Panama on, with the exact message @FR-ASM-002.2 @BR-ASM-002.2', async () => {
    const attempt = assertPeriodWritable(prisma(), teacher, 'P1', 'S1', new Date('2026-07-06T05:00:00Z'));
    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
    await expect(attempt).rejects.toThrow(
      'El periodo Trimestre 2 ya no admite cambios. Pide a la administración que lo modifique.',
    );
    await expect(attempt).rejects.toMatchObject({ response: apiError('grades.periodLocked', { period: 'Trimestre 2' }) });
  });

  it('reads the date in the school timezone, not the server one', async () => {
    const utc = prisma({ timezone: 'UTC', gradeGraceDays: 5 });
    await expect(assertPeriodWritable(utc, teacher, 'P1', 'S1', new Date('2026-07-06T04:59:00Z'))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('honours zero grace days', async () => {
    const strict = prisma({ timezone: 'America/Panama', gradeGraceDays: 0 });
    await expect(assertPeriodWritable(strict, teacher, 'P1', 'S1', new Date('2026-07-01T12:00:00Z'))).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(assertPeriodWritable(strict, teacher, 'P1', 'S1', new Date('2026-06-30T12:00:00Z'))).resolves.toBeUndefined();
  });

  it('lets an admin through in review @FR-ASM-002.3', async () => {
    await expect(assertPeriodWritable(prisma(), admin, 'P1', 'S1', new Date('2026-09-01T12:00:00Z'))).resolves.toBeUndefined();
  });

  it('answers 400 for an unknown period and 404 for an unknown school', async () => {
    await expect(assertPeriodWritable(prisma(undefined, null), teacher, 'P1', 'S1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(assertPeriodWritable(prisma(null), teacher, 'P1', 'S1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 409 "El periodo … está cerrado" to the admin and the teacher of a closed period @FR-ASM-002.7 @BR-ASM-002.3', async () => {
    const closed = prisma(undefined, undefined, { id: 'c1' });
    for (const who of [admin, teacher]) {
      const attempt = assertPeriodWritable(closed, who, 'P1', 'S1', new Date('2026-09-01T12:00:00Z'));
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      await expect(attempt).rejects.toThrow('El periodo Trimestre 2 está cerrado');
    }
    await expect(assertPeriodWritable(closed, admin, 'P1', 'S1')).rejects.toMatchObject({
      response: apiError('grades.periodClosed', { period: 'Trimestre 2' }),
    });
  });

  it('reads the closure of this school and period', async () => {
    const db = prisma();
    await assertPeriodWritable(db, admin, 'P1', 'S1', new Date('2026-09-01T12:00:00Z'));
    expect((db as never as { schoolPeriodClosure: { findUnique: jest.Mock } }).schoolPeriodClosure.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { schoolId_periodId: { schoolId: 'S1', periodId: 'P1' } } }),
    );
  });
});
