import { FormatLanguage, formatsFor } from './formats';
import { formatMoney } from './store-format';

/**
 * The guardian's home (HOM-001 FR .18–.23): response shapes of `GET /api/v1/home/parent/*` and the
 * Spanish labels and formatting both clients show, so the web parent home and the mobile Inicio
 * (MOB-003-S01) read the same data the same way.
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

export function assignmentTypeOf(item: Pick<HomeWorkItem, 'type'>): { label: string; tone: HomeTone } {
  return ASSIGNMENT_TYPE_LABELS[item.type] ?? ASSIGNMENT_TYPE_LABELS.NEW;
}

export function workStatusOf(item: Pick<HomeWorkItem, 'status' | 'score'>): { label: string; tone: HomeTone } {
  const status = WORK_STATUS_LABELS[item.status];
  return item.status === 'CALIFICADA' && item.score !== null
    ? { ...status, label: `${status.label} · ${gradeText(item.score)}` }
    : status;
}

export function workDueLabel(item: Pick<HomeWorkItem, 'status' | 'dueAt'>, language?: FormatLanguage): string {
  // `language` writes the date only; the words around it are translated with their screen.
  const when = language
    ? formatsFor(language).weekdayDate(item.dueAt)
    : new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(item.dueAt));
  return item.status === 'VENCIDA' ? `venció ${when}` : `vence ${when}`;
}

const percent = new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 0 });

/** The KPI tiles' value and helper text (FR-HOM-001.20). */
export function averageKpi(kpis: ParentKpiValues): { value: string; helper: string } {
  const avg = kpis.average;
  const value =
    avg.value === null ? '—' : avg.max !== null ? `${gradeText(avg.value)} / ${gradeText(avg.max)}` : gradeText(avg.value);
  let helper = 'Este periodo';
  if (avg.delta !== null && avg.previousPeriodName) {
    helper =
      avg.delta === 0
        ? `Igual que en ${avg.previousPeriodName}`
        : `${avg.delta > 0 ? '+' : '−'}${gradeText(Math.abs(avg.delta))} vs ${avg.previousPeriodName}`;
  }
  return { value, helper };
}

export function attendanceKpi(kpis: ParentKpiValues, language?: FormatLanguage): { value: string; helper: string } {
  const a = kpis.attendance;
  if (!a) return { value: '—', helper: 'Sin periodo activo' };
  return {
    value:
      a.rate === null
        ? '—'
        : language
          ? formatsFor(language).percent(a.rate, { maxFractionDigits: 0 })
          : percent.format(a.rate),
    helper: `${pluralEs(a.absences, 'ausencia', 'ausencias')} · ${pluralEs(a.late, 'tardanza', 'tardanzas')}`,
  };
}

export function pendingKpi(kpis: ParentKpiValues): { value: string; helper: string } {
  const p = kpis.pending;
  const helper = p.total === 0 ? 'Nada pendiente' : p.overdue > 0 ? pluralEs(p.overdue, 'vencida', 'vencidas') : 'Próximas dos semanas';
  return { value: String(p.total), helper };
}

/** Null when the guardian may not see finances (BR-HOM-001.16). */
export function balanceKpi(
  kpis: ParentKpiValues,
  currency: string,
  language?: FormatLanguage,
): { value: string; helper: string } | null {
  const b = kpis.balance;
  if (!b) return null;
  const money = (amount: number) => (language ? formatsFor(language).money(amount, currency) : formatMoney(amount, currency));
  const helper =
    b.overdue > 0 ? `${money(b.overdue)} vencido` : b.amount > 0 ? 'Sin pagos vencidos' : 'Al día con los pagos';
  return { value: money(b.amount), helper };
}
