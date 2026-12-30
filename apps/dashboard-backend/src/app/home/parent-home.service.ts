import { formatsFor, ORG_PARAM, personName, preview } from '@/shared';
import type { AuthUserContext, Language } from '@/auth';
import { apiError, requestLanguage } from '@/auth/errors';
import { AttendanceStatus } from '@generated/prisma';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { cents, fromCents, outstandingCents } from '../finance/charge-status';
import { StudentProgress, StudentWork } from './entities/student-home.entity';
import {
  AccountStatus,
  ParentAccount,
  ParentAlert,
  ParentChildHome,
  ParentChildren,
  ParentKpis,
  ParentThread,
} from './entities/parent-home.entity';
import { addDays, utcDate } from './home-time';
import { ALERT_TEXTS } from './parent-alert-texts';
import { StudentContext, StudentHomeService } from './student-home.service';

/** BR-HOM-001.9 / FR-HOM-001.19 windows, fixed in v1 (Q5). */
export const PARENT_ALERTS = { absenceDays: 7, chargeDueDays: 7, late: 3 } as const;
/** FR-HOM-001.21 / .23 list sizes. */
export const PARENT_LISTS = { recentGrades: 4, messages: 4 } as const;
const PREVIEW_LENGTH = 140;

interface OpenCharge {
  description: string;
  outstanding: number;
  dueDate: Date;
}

/** BR-HOM-001.14: outstanding on the child's non-cancelled charges (FIN-001). */
interface FinanceFacts {
  balance: number;
  /** Charges with an outstanding amount, by due date. */
  open: OpenCharge[];
  overdue: OpenCharge[];
  dueSoon: OpenCharge[];
  lastPayment: { amount: number; paidAt: Date } | null;
}

/** `Perm.VIEW_FINANCIALS` */
const VIEW_FINANCIALS = 'VIEW_FINANCIALS';

interface ChildFacts {
  ctx: StudentContext;
  work: StudentWork;
  progress: StudentProgress;
  /** ABSENT records of the last 7 days, newest first. */
  absences: { date: Date; course: string }[];
  lateThisWeek: number;
  /** Null without VIEW_FINANCIALS. */
  finance: FinanceFacts | null;
  currencyCode: string;
}

/** Parent home read models (HOM-001, parent sections). Scope: the caller's linked children (BR-HOM-001.9). */
@Injectable()
export class ParentHomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly studentHome: StudentHomeService,
  ) {}

  /** FR-HOM-001.18: one entry per linked child with its alert count, and the default selection. */
  async children(user: AuthUserContext | undefined): Promise<ParentChildren> {
    const userId = requireUser(user);
    const [parents, me] = await Promise.all([
      this.prisma.parent.findMany({
        where: { userId },
        select: {
          students: {
            select: {
              id: true,
              firstName: true,
              fatherName: true,
              organizationId: true,
              classGroup: { select: { id: true, name: true } },
              school: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, name: true } }),
    ]);
    if (!parents.length) throw new ForbiddenException(apiError('family.noGuardianProfile'));

    const byId = new Map(parents.flatMap((p) => p.students).map((s) => [s.id, s]));
    const finance = canSeeFinance(user);
    const children = await Promise.all(
      [...byId.values()].map(async (s) => {
        const facts = await this.facts(s.id, finance);
        return {
          studentId: s.id,
          name: `${s.firstName} ${s.fatherName}`.trim(),
          organizationId: s.organizationId,
          classGroup: s.classGroup,
          school: s.school,
          alertCount: buildAlerts(facts).length,
        };
      }),
    );
    children.sort((a, b) => a.name.localeCompare(b.name));
    const preferred = [...children].sort((a, b) => b.alertCount - a.alertCount || a.name.localeCompare(b.name))[0];

    return {
      firstName: me?.firstName?.trim() || me?.name?.split(' ')[0] || '',
      defaultStudentId: preferred?.studentId ?? null,
      children,
    };
  }

  /** FR-HOM-001.19 alerts and FR-HOM-001.20 KPIs of one linked child. */
  async child(
    user: AuthUserContext | undefined,
    studentId: string,
    acceptLanguage?: string,
  ): Promise<ParentChildHome> {
    const userId = requireUser(user);
    const linked = await this.linkedChild(userId, studentId);

    // BR-LOC-001.11: what the API writes here is in the language of the request.
    const language = await requestLanguage(
      { headers: { 'accept-language': acceptLanguage }, user },
      () => this.prisma,
    );
    const [facts, messages] = await Promise.all([
      this.facts(linked.id, canSeeFinance(user)),
      this.childThreads(userId, linked.id, language),
    ]);
    const { progress, work, finance } = facts;
    const kpis: ParentKpis = {
      average: {
        value: progress.average.value,
        max: progress.scale?.maximum ?? null,
        delta: progress.average.delta,
        previousPeriodName: progress.previousPeriod?.name ?? null,
      },
      attendance: progress.attendance,
      pending: {
        total: work.items.filter((i) => i.status === 'PENDIENTE' || i.status === 'VENCIDA').length,
        overdue: work.items.filter((i) => i.status === 'VENCIDA').length,
      },
      balance: finance
        ? { amount: finance.balance, overdue: finance.overdue.reduce((sum, c) => sum + c.outstanding, 0) }
        : null,
    };

    return {
      student: {
        id: linked.id,
        name: `${linked.firstName} ${linked.fatherName}`.trim(),
        firstName: linked.firstName,
        classGroup: linked.classGroup,
        school: linked.school,
      },
      currencyCode: facts.currencyCode,
      alerts: buildAlerts(facts, language),
      kpis,
      work: work.items,
      recentGrades: progress.recentGrades,
      messages,
    };
  }

  /** FR-HOM-001.22: where the child's account stands (the controller requires VIEW_FINANCIALS). */
  async account(user: AuthUserContext | undefined, studentId: string): Promise<ParentAccount> {
    const userId = requireUser(user);
    const linked = await this.linkedChild(userId, studentId);
    const ctx = await this.studentHome.contextForStudent(linked.id);
    const [finance, school] = await Promise.all([
      this.finance(linked.id, ctx.local.date),
      this.prisma.school.findUnique({ where: { id: ctx.student.school.id }, select: { currencyCode: true } }),
    ]);

    const overdue = finance.overdue.reduce((sum, c) => sum + c.outstanding, 0);
    const status: AccountStatus = overdue > 0 ? 'VENCIDO' : finance.balance > 0 ? 'PENDIENTE' : 'AL_DIA';
    const next = finance.open.find((c) => !finance.overdue.includes(c)) ?? finance.open[0] ?? null;
    return {
      currencyCode: school?.currencyCode ?? 'USD',
      status,
      balance: finance.balance,
      overdue,
      nextCharge: next
        ? { description: next.description, outstanding: next.outstanding, dueDate: next.dueDate.toISOString().slice(0, 10) }
        : null,
      lastPayment: finance.lastPayment
        ? { amount: finance.lastPayment.amount, paidAt: finance.lastPayment.paidAt.toISOString().slice(0, 10) }
        : null,
    };
  }

  /** BR-HOM-001.9: the student, only if linked to the caller. */
  private linkedChild(userId: string, studentId: string) {
    return linkedChildOrThrow(this.prisma, userId, studentId);
  }

  private async childThreads(userId: string, studentId: string, language: Language): Promise<ParentThread[]> {
    const schoolStaff = ALERT_TEXTS[language].schoolStaff;
    const conversations = await this.prisma.directConversation.findMany({
      where: { parentUserId: userId, studentId, messages: { some: {} } },
      orderBy: { lastMessageAt: 'desc' },
      take: PARENT_LISTS.messages,
      select: {
        id: true,
        parentLastReadAt: true,
        kind: true,
        staffUser: { select: { name: true, firstName: true, lastName: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { body: true, createdAt: true, senderId: true, sender: { select: { name: true, firstName: true, lastName: true } } },
        },
      },
    });

    return conversations.map((c) => {
      const last = c.messages[0];
      return {
        id: c.id,
        // COM-004 BR .14: a school inbox conversation is with "Personal de la escuela", never a person.
        title: c.kind === 'SCHOOL_INBOX' ? schoolStaff : personName(c.staffUser),
        senderName: c.kind === 'SCHOOL_INBOX' && last.senderId !== userId ? schoolStaff : personName(last.sender),
        lastMessageAt: last.createdAt.toISOString(),
        preview: preview(last.body, PREVIEW_LENGTH),
        unread: last.senderId !== userId && (!c.parentLastReadAt || last.createdAt > c.parentLastReadAt),
      };
    });
  }

  /** The child's charges and the last payment on its family account (FIN-001). */
  private async finance(studentId: string, today: string): Promise<FinanceFacts> {
    const [charges, lastPayment] = await Promise.all([
      this.prisma.charge.findMany({
        where: { studentId, cancelledAt: null },
        select: { netAmount: true, paidAmount: true, dueDate: true, description: true, cancelledAt: true },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.payment.findFirst({
        where: { status: 'COMPLETED', account: { students: { some: { studentId } } } },
        select: { amount: true, receivedAt: true },
        orderBy: [{ receivedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);
    const todayDate = utcDate(today);
    const soonLimit = utcDate(addDays(today, PARENT_ALERTS.chargeDueDays));
    const open = charges
      .map((c) => ({ description: c.description, dueDate: c.dueDate, outstanding: fromCents(outstandingCents(c)) }))
      .filter((c) => c.outstanding > 0);
    return {
      balance: fromCents(charges.reduce((sum, c) => sum + outstandingCents(c), 0)),
      open,
      overdue: open.filter((c) => c.dueDate < todayDate),
      dueSoon: open.filter((c) => c.dueDate >= todayDate && c.dueDate <= soonLimit),
      lastPayment: lastPayment ? { amount: fromCents(cents(lastPayment.amount)), paidAt: lastPayment.receivedAt } : null,
    };
  }

  private async facts(studentId: string, withFinance: boolean): Promise<ChildFacts> {
    const ctx = await this.studentHome.contextForStudent(studentId);
    const { local } = ctx;
    const today = utcDate(local.date);

    const [work, progress, absenceRows, lateThisWeek, school, finance] = await Promise.all([
      this.studentHome.workFor(ctx),
      this.studentHome.progressFor(ctx, { recentGrades: PARENT_LISTS.recentGrades }),
      this.prisma.attendanceRecord.findMany({
        where: {
          studentId,
          status: AttendanceStatus.ABSENT,
          attendanceSession: {
            organizationId: ctx.organizationId,
            date: { gte: utcDate(addDays(local.date, -(PARENT_ALERTS.absenceDays - 1))), lte: today },
          },
        },
        select: { attendanceSession: { select: { date: true, course: { select: { subject: { select: { name: true } } } } } } },
        orderBy: { attendanceSession: { date: 'desc' } },
      }),
      this.prisma.attendanceRecord.count({
        where: {
          studentId,
          status: AttendanceStatus.LATE,
          attendanceSession: {
            organizationId: ctx.organizationId,
            date: { gte: utcDate(local.weekStart), lte: utcDate(local.weekEnd) },
          },
        },
      }),
      this.prisma.school.findUnique({ where: { id: ctx.student.school.id }, select: { currencyCode: true } }),
      withFinance ? this.finance(studentId, local.date) : Promise.resolve(null),
    ]);

    return {
      ctx,
      work,
      progress,
      absences: absenceRows.map((r) => ({ date: r.attendanceSession.date, course: r.attendanceSession.course.subject.name })),
      lateThisWeek,
      finance,
      currencyCode: school?.currencyCode ?? 'USD',
    };
  }
}

/** The child's grades in one course: the web's progress page; the app opens the course's *Notas*. */
function courseGradesLink(ctx: StudentContext, courseId: string): string {
  const query = new URLSearchParams({ student: ctx.student.id, course: courseId, tab: 'grades', [ORG_PARAM]: ctx.organizationId });
  return `/parent/progress?${query.toString()}`;
}

/** FR-HOM-001.19: danger alerts first, then warnings. */
export function buildAlerts(facts: ChildFacts, language: Language = 'es'): ParentAlert[] {
  const alerts: ParentAlert[] = [];
  const texts = ALERT_TEXTS[language];
  const money = (amount: number) => formatsFor(language).money(amount, facts.currencyCode);
  const day = new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  // COM-003: parents answer direct messages; staff start them (BR .1).
  const write = { label: texts.viewMessages, link: '/communication/direct' };
  const progressLink = { label: texts.viewProgress, link: '/parent/progress' };
  const account = { label: texts.viewAccount, link: '/parent/finances' };

  if (facts.absences.length) {
    const latest = facts.absences[0];
    alerts.push({
      kind: 'ABSENCE',
      tone: 'danger',
      title: texts.absences(facts.absences.length),
      detail: `${capitalize(day.format(latest.date))} · ${latest.course}`,
      action: write,
    });
  }

  const scale = facts.progress.scale;
  if (scale) {
    for (const course of facts.progress.courses.filter((c) => c.band === 'BELOW' && c.average !== null)) {
      alerts.push({
        kind: 'BELOW_PASS',
        tone: 'danger',
        title: texts.lowGrade(course.subjectName),
        detail: texts.lowGradeDetail(course.average?.toFixed(1) ?? '', scale.minimumApproval.toFixed(1)),
        // The course's published grades (as a grade notification opens them), not the message list.
        action: { label: texts.viewGrades, link: courseGradesLink(facts.ctx, course.id) },
      });
    }
  }

  if (facts.finance?.overdue.length) {
    const total = facts.finance.overdue.reduce((sum, c) => sum + c.outstanding, 0);
    const first = facts.finance.overdue[0];
    alerts.push({
      kind: 'CHARGE_OVERDUE',
      tone: 'danger',
      title: texts.overduePayments(facts.finance.overdue.length),
      detail:
        facts.finance.overdue.length === 1
          ? `${first.description || texts.charge} · ${money(total)}`
          : texts.outstanding(money(total)),
      action: account,
    });
  }

  const overdueWork = facts.work.items.filter((i) => i.status === 'VENCIDA');
  if (overdueWork.length) {
    const oldest = overdueWork[0];
    alerts.push({
      kind: 'OVERDUE_WORK',
      tone: 'warning',
      title: texts.overdueWork(overdueWork.length),
      detail: `${oldest.title} · ${oldest.course.subjectName}`,
      action: progressLink,
    });
  }

  if (facts.finance?.dueSoon.length) {
    const next = facts.finance.dueSoon[0];
    const when = day.format(next.dueDate);
    alerts.push({
      kind: 'CHARGE_DUE_SOON',
      tone: 'warning',
      title: texts.paymentDueSoon,
      detail: `${next.description || texts.charge} · ${money(next.outstanding)} · ${texts.due(when)}`,
      action: account,
    });
  }

  if (facts.lateThisWeek >= PARENT_ALERTS.late) {
    alerts.push({
      kind: 'LATE',
      tone: 'warning',
      title: texts.lateThisWeek(facts.lateThisWeek),
      detail: texts.recordedByTeachers,
      action: progressLink,
    });
  }

  return alerts;
}

/**
 * BR-HOM-001.9: the student, only if one of the caller's parent profiles is linked to them (any
 * organization); 403 otherwise. Shared by the parent home and the guardian's Cursos (MOB-003-S04).
 */
export async function linkedChildOrThrow(prisma: PrismaService, userId: string, studentId: string) {
  const linked = await prisma.student.findFirst({
    where: { id: studentId, parents: { some: { userId } } },
    select: {
      id: true,
      firstName: true,
      fatherName: true,
      classGroup: { select: { id: true, name: true } },
      school: { select: { id: true, name: true } },
    },
  });
  if (!linked) throw new ForbiddenException(apiError('family.studentDenied'));
  return linked;
}

function requireUser(user: AuthUserContext | undefined): string {
  if (!user?.userId) throw new ForbiddenException(apiError('access.notAuthenticated'));
  return user.userId;
}

/** BR-HOM-001.16: finance figures only with VIEW_FINANCIALS (admins pass any check). */
function canSeeFinance(user: AuthUserContext | undefined) {
  const role = (user?.role ?? '').toUpperCase();
  // The key as a string: importing `Perm` from '@/auth' at runtime would load the auth guard stack.
  return ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'].includes(role) || !!user?.permissions?.includes(VIEW_FINANCIALS);
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
