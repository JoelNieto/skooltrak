import { FormatLanguage, formatsFor } from './formats';
import { formatMoney } from './store-format';

/**
 * The guardian's home (HOM-001 FR .18–.23): response shapes of `GET /api/v1/home/parent/*` and the
 * labels and formatting both clients show, so the web parent home and the mobile Inicio (MOB-003-S01)
 * read the same data the same way. The helpers take the reader's language (LOC-001-S09); left out, they
 * write Spanish as the mobile app shows it.
 */

export interface HomeRef {
  id: string;
  name: string;
}

/** `GET /api/v1/home/parent/children` (FR-HOM-001.18). */
export interface ParentChildSummary {
  studentId: string;
  name: string;
  organizationId: string;
  classGroup: HomeRef | null;
  school: HomeRef;
  alertCount: number;
}

export interface ParentChildrenResponse {
  firstName: string;
  defaultStudentId: string | null;
  children: ParentChildSummary[];
}

export type ParentAlertKind = 'ABSENCE' | 'OVERDUE_WORK' | 'BELOW_PASS' | 'CHARGE_OVERDUE' | 'CHARGE_DUE_SOON' | 'LATE';

export interface ParentAlertItem {
  kind: ParentAlertKind;
  tone: 'danger' | 'warning';
  title: string;
  detail: string;
  /** A web route (FR-HOM-001.19). */
  action: { label: string; link: string };
}

export type HomeAssignmentType = 'HOMEWORK' | 'EXAM' | 'QUIZ' | 'PROJECT' | 'PAPER' | 'NEW';
export type HomeWorkStatus = 'CALIFICADA' | 'EXENTA' | 'PENDIENTE' | 'ENTREGADO' | 'VENCIDA' | 'PRESENCIAL';
export type HomeGradeBand = 'EXCELLENT' | 'PASSING' | 'BELOW';

/** A course reference with its subject's name: the family app's course title. */
export interface HomeCourseRef extends HomeRef {
  subjectName: string;
}

export interface HomeWorkItem {
  assignmentId: string;
  title: string;
  type: HomeAssignmentType;
  course: HomeCourseRef;
  dueAt: string;
  status: HomeWorkStatus;
  /** The published score when CALIFICADA (FR-ACA-001.17). */
  score: number | null;
}

export interface HomeRecentGrade {
  id: string;
  title: string;
  course: HomeCourseRef;
  score: number;
  band: HomeGradeBand | null;
  date: string;
}

export interface ParentThreadItem {
  id: string;
  title: string;
  senderName: string;
  lastMessageAt: string;
  preview: string;
  unread: boolean;
}

export interface ParentKpiValues {
  average: { value: number | null; max: number | null; delta: number | null; previousPeriodName: string | null };
  attendance: { rate: number | null; absences: number; late: number } | null;
  pending: { total: number; overdue: number };
  /** Null without VIEW_FINANCIALS (BR-HOM-001.16). */
  balance: { amount: number; overdue: number } | null;
}

/** `GET /api/v1/home/parent/child/:studentId` (FR-HOM-001.19–.21, .23). */
export interface ParentChildHomeResponse {
  student: { id: string; name: string; firstName: string; classGroup: HomeRef | null; school: HomeRef };
  currencyCode: string;
  alerts: ParentAlertItem[];
  kpis: ParentKpiValues;
  work: HomeWorkItem[];
  recentGrades: HomeRecentGrade[];
  messages: ParentThreadItem[];
}

export type ParentAccountStatus = 'AL_DIA' | 'PENDIENTE' | 'VENCIDO';

/** `GET /api/v1/home/parent/child/:studentId/account` (FR-HOM-001.22). */
export interface ParentAccountResponse {
  currencyCode: string;
  status: ParentAccountStatus;
  balance: number;
  overdue: number;
  nextCharge: { description: string; outstanding: number; dueDate: string } | null;
  lastPayment: { amount: number; paidAt: string } | null;
}

/** Badge tones these labels use; a subset of `libs/ui` `BadgeTone`. */
export type HomeTone = 'neutral' | 'action' | 'info' | 'success' | 'warning' | 'danger';

export const ASSIGNMENT_TYPE_LABELS: Record<HomeAssignmentType, { label: string; tone: HomeTone }> = {
  NEW: { label: 'Nuevo', tone: 'neutral' },
  HOMEWORK: { label: 'Tarea', tone: 'info' },
  EXAM: { label: 'Examen', tone: 'warning' },
  PROJECT: { label: 'Proyecto', tone: 'action' },
  QUIZ: { label: 'Quiz', tone: 'neutral' },
  PAPER: { label: 'Ensayo', tone: 'success' },
};

export const WORK_STATUS_LABELS: Record<HomeWorkStatus, { label: string; tone: HomeTone }> = {
  // FR-ACA-001.17: the label of CALIFICADA gets the score ("Calificada · 4.5").
  CALIFICADA: { label: 'Calificada', tone: 'success' },
  EXENTA: { label: 'Exenta', tone: 'neutral' },
  PENDIENTE: { label: 'Pendiente', tone: 'warning' },
  ENTREGADO: { label: 'Entregado', tone: 'success' },
  VENCIDA: { label: 'Vencida', tone: 'danger' },
  PRESENCIAL: { label: 'Presencial', tone: 'neutral' },
};

export const GRADE_BAND_TONES: Record<HomeGradeBand, HomeTone> = { EXCELLENT: 'success', PASSING: 'action', BELOW: 'danger' };

export const ACCOUNT_STATUS_LABELS: Record<ParentAccountStatus, { label: string; tone: HomeTone }> = {
  AL_DIA: { label: 'Al día', tone: 'success' },
  PENDIENTE: { label: 'Pendiente', tone: 'warning' },
  VENCIDO: { label: 'Vencido', tone: 'danger' },
};

export function pluralEs(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Scores and averages show one decimal. */
export function gradeText(n: number): string {
  return n.toFixed(1);
}

type LabelledLanguage = Exclude<FormatLanguage, 'es'>;

/** The labels in the other languages; the Spanish ones are the `*_LABELS` above. */
const TYPE_WORDS: Record<LabelledLanguage, Record<HomeAssignmentType, string>> = {
  en: { NEW: 'New', HOMEWORK: 'Homework', EXAM: 'Exam', PROJECT: 'Project', QUIZ: 'Quiz', PAPER: 'Essay' },
};
const STATUS_WORDS: Record<LabelledLanguage, Record<HomeWorkStatus, string>> = {
  en: {
    CALIFICADA: 'Graded',
    EXENTA: 'Excused',
    PENDIENTE: 'Pending',
    ENTREGADO: 'Submitted',
    VENCIDA: 'Overdue',
    PRESENCIAL: 'In class',
  },
};
const ACCOUNT_WORDS: Record<LabelledLanguage, Record<ParentAccountStatus, string>> = {
  en: { AL_DIA: 'Up to date', PENDIENTE: 'Pending', VENCIDO: 'Overdue' },
};

const count = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('{n}', String(n)));

/** The sentences around the values. Both languages, or it doesn't compile (BR-LOC-001.10). */
const WORDS: Record<
  FormatLanguage,
  {
    due: (when: string) => string;
    wasDue: (when: string) => string;
    thisPeriod: string;
    sameAs: (period: string) => string;
    versus: (delta: string, period: string) => string;
    noPeriod: string;
    attendance: (absences: number, late: number) => string;
    nothingDue: string;
    overdueWork: (n: number) => string;
    nextTwoWeeks: string;
    overdueMoney: (money: string) => string;
    noOverdue: string;
    upToDate: string;
  }
> = {
  es: {
    due: (when) => `vence ${when}`,
    wasDue: (when) => `venció ${when}`,
    thisPeriod: 'Este periodo',
    sameAs: (period) => `Igual que en ${period}`,
    versus: (delta, period) => `${delta} vs ${period}`,
    noPeriod: 'Sin periodo activo',
    attendance: (absences, late) =>
      `${pluralEs(absences, 'ausencia', 'ausencias')} · ${pluralEs(late, 'tardanza', 'tardanzas')}`,
    nothingDue: 'Nada pendiente',
    overdueWork: (n) => pluralEs(n, 'vencida', 'vencidas'),
    nextTwoWeeks: 'Próximas dos semanas',
    overdueMoney: (money) => `${money} vencido`,
    noOverdue: 'Sin pagos vencidos',
    upToDate: 'Al día con los pagos',
  },
  en: {
    due: (when) => `due ${when}`,
    wasDue: (when) => `was due ${when}`,
    thisPeriod: 'This period',
    sameAs: (period) => `Same as ${period}`,
    versus: (delta, period) => `${delta} vs. ${period}`,
    noPeriod: 'No active period',
    attendance: (absences, late) =>
      `${count(absences, '1 absence', '{n} absences')} · ${count(late, '1 late arrival', '{n} late arrivals')}`,
    nothingDue: 'Nothing due',
    overdueWork: (n) => `${n} overdue`,
    nextTwoWeeks: 'Next two weeks',
    overdueMoney: (money) => `${money} overdue`,
    noOverdue: 'No overdue payments',
    upToDate: 'Payments up to date',
  },
};

type Label = { label: string; tone: HomeTone };

export function assignmentTypeOf(item: Pick<HomeWorkItem, 'type'>, language: FormatLanguage = 'es'): Label {
  const type = ASSIGNMENT_TYPE_LABELS[item.type] ? item.type : 'NEW';
  const spanish = ASSIGNMENT_TYPE_LABELS[type];
  return language === 'es' ? spanish : { ...spanish, label: TYPE_WORDS[language][type] };
}

export function workStatusOf(item: Pick<HomeWorkItem, 'status' | 'score'>, language: FormatLanguage = 'es'): Label {
  const spanish = WORK_STATUS_LABELS[item.status];
  const status = language === 'es' ? spanish : { ...spanish, label: STATUS_WORDS[language][item.status] };
  return item.status === 'CALIFICADA' && item.score !== null
    ? { ...status, label: `${status.label} · ${gradeText(item.score)}` }
    : status;
}

export function accountStatusOf(status: ParentAccountStatus, language: FormatLanguage = 'es'): Label {
  const spanish = ACCOUNT_STATUS_LABELS[status];
  return language === 'es' ? spanish : { ...spanish, label: ACCOUNT_WORDS[language][status] };
}

export function workDueLabel(item: Pick<HomeWorkItem, 'status' | 'dueAt'>, language?: FormatLanguage): string {
  const words = WORDS[language ?? 'es'];
  const when = language
    ? formatsFor(language).weekdayDate(item.dueAt)
    : new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(item.dueAt));
  return item.status === 'VENCIDA' ? words.wasDue(when) : words.due(when);
}

const percent = new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 0 });

/** The KPI tiles' value and helper text (FR-HOM-001.20). */
export function averageKpi(
  kpis: ParentKpiValues,
  language: FormatLanguage = 'es',
): { value: string; helper: string } {
  const words = WORDS[language];
  const avg = kpis.average;
  const value =
    avg.value === null ? '—' : avg.max !== null ? `${gradeText(avg.value)} / ${gradeText(avg.max)}` : gradeText(avg.value);
  let helper = words.thisPeriod;
  if (avg.delta !== null && avg.previousPeriodName) {
    helper =
      avg.delta === 0
        ? words.sameAs(avg.previousPeriodName)
        : words.versus(`${avg.delta > 0 ? '+' : '−'}${gradeText(Math.abs(avg.delta))}`, avg.previousPeriodName);
  }
  return { value, helper };
}

export function attendanceKpi(kpis: ParentKpiValues, language?: FormatLanguage): { value: string; helper: string } {
  const words = WORDS[language ?? 'es'];
  const a = kpis.attendance;
  if (!a) return { value: '—', helper: words.noPeriod };
  return {
    value:
      a.rate === null
        ? '—'
        : language
          ? formatsFor(language).percent(a.rate, { maxFractionDigits: 0 })
          : percent.format(a.rate),
    helper: words.attendance(a.absences, a.late),
  };
}

export function pendingKpi(
  kpis: ParentKpiValues,
  language: FormatLanguage = 'es',
): { value: string; helper: string } {
  const words = WORDS[language];
  const p = kpis.pending;
  const helper = p.total === 0 ? words.nothingDue : p.overdue > 0 ? words.overdueWork(p.overdue) : words.nextTwoWeeks;
  return { value: String(p.total), helper };
}

/** Null when the guardian may not see finances (BR-HOM-001.16). */
export function balanceKpi(
  kpis: ParentKpiValues,
  currency: string,
  language?: FormatLanguage,
): { value: string; helper: string } | null {
  const words = WORDS[language ?? 'es'];
  const b = kpis.balance;
  if (!b) return null;
  const money = (amount: number) => (language ? formatsFor(language).money(amount, currency) : formatMoney(amount, currency));
  const helper =
    b.overdue > 0 ? words.overdueMoney(money(b.overdue)) : b.amount > 0 ? words.noOverdue : words.upToDate;
  return { value: money(b.amount), helper };
}
