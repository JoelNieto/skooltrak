import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { assertPeriodWritable, canWriteGrades, gradeDeadline, periodLockedMessage, periodState } from './period-state';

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

describe('assertPeriodWritable', () => {
  const teacher = { userId: 'u-teacher', role: 'TEACHER', organizationId: 'org-1' } as never;
  const admin = { userId: 'u-admin', role: 'ORG_ADMIN', organizationId: 'org-1' } as never;
  const prisma = (school: object | null = { timezone: 'America/Panama', gradeGraceDays: 5 }, found: object | null = { name: 'Trimestre 2', ...period }) =>
    ({
      period: { findUnique: jest.fn().mockResolvedValue(found) },
      school: { findUnique: jest.fn().mockResolvedValue(school) },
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
    expect(periodLockedMessage('Trimestre 2')).toBe(
      'El periodo Trimestre 2 ya no admite cambios. Pide a la administración que lo modifique.',
    );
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
});
