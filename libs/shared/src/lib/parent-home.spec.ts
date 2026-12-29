import {
  ACCOUNT_STATUS_LABELS,
  assignmentTypeOf,
  attendanceKpi,
  averageKpi,
  balanceKpi,
  HomeAssignmentType,
  HomeWorkStatus,
  ParentAccountStatus,
  ParentKpiValues,
  pendingKpi,
  workDueLabel,
  workStatusOf,
} from './parent-home';

/** The guardian home's labels and figures, as both apps show them without a language (the mobile app's case). */

const kpis = (over: Partial<ParentKpiValues> = {}): ParentKpiValues => ({
  average: { value: 4.2, max: 5, delta: 0.3, previousPeriodName: 'I Trimestre' },
  attendance: { rate: 0.925, absences: 1, late: 2 },
  pending: { total: 3, overdue: 1 },
  balance: { amount: 100, overdue: 25 },
  ...over,
});

const TYPES: HomeAssignmentType[] = ['NEW', 'HOMEWORK', 'EXAM', 'PROJECT', 'QUIZ', 'PAPER'];
const STATUSES: HomeWorkStatus[] = ['CALIFICADA', 'EXENTA', 'PENDIENTE', 'ENTREGADO', 'VENCIDA', 'PRESENCIAL'];
const due = '2026-12-04T15:00:00Z';
const esDate = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(due));

describe('parent home texts in Spanish @FR-LOC-001.7', () => {
  it('names the types of work', () => {
    expect(TYPES.map((type) => assignmentTypeOf({ type }))).toEqual([
      { label: 'Nuevo', tone: 'neutral' },
      { label: 'Tarea', tone: 'info' },
      { label: 'Examen', tone: 'warning' },
      { label: 'Proyecto', tone: 'action' },
      { label: 'Quiz', tone: 'neutral' },
      { label: 'Ensayo', tone: 'success' },
    ]);
  });

  it('names the statuses, with the score of a graded one', () => {
    expect(STATUSES.map((status) => workStatusOf({ status, score: null }).label)).toEqual([
      'Calificada',
      'Exenta',
      'Pendiente',
      'Entregado',
      'Vencida',
      'Presencial',
    ]);
    expect(workStatusOf({ status: 'CALIFICADA', score: 4 })).toEqual({ label: 'Calificada · 4.0', tone: 'success' });
    expect(Object.values(ACCOUNT_STATUS_LABELS).map((s) => s.label)).toEqual(['Al día', 'Pendiente', 'Vencido']);
    expect(Object.keys(ACCOUNT_STATUS_LABELS) as ParentAccountStatus[]).toEqual(['AL_DIA', 'PENDIENTE', 'VENCIDO']);
  });

  it('says when work is or was due', () => {
    expect(workDueLabel({ status: 'PENDIENTE', dueAt: due })).toBe(`vence ${esDate}`);
    expect(workDueLabel({ status: 'VENCIDA', dueAt: due })).toBe(`venció ${esDate}`);
    expect(workDueLabel({ status: 'PENDIENTE', dueAt: due }, 'es')).toBe('vence vie, 4 dic');
  });

  it('writes the figures', () => {
    expect(averageKpi(kpis())).toEqual({ value: '4.2 / 5.0', helper: '+0.3 vs I Trimestre' });
    expect(
      averageKpi(kpis({ average: { value: 4, max: null, delta: -0.5, previousPeriodName: 'I Trimestre' } })),
    ).toEqual({ value: '4.0', helper: '−0.5 vs I Trimestre' });
    expect(averageKpi(kpis({ average: { value: 4, max: 5, delta: 0, previousPeriodName: 'I Trimestre' } })).helper).toBe(
      'Igual que en I Trimestre',
    );
    expect(averageKpi(kpis({ average: { value: null, max: null, delta: null, previousPeriodName: null } }))).toEqual({
      value: '—',
      helper: 'Este periodo',
    });
    expect(attendanceKpi(kpis()).helper).toBe('1 ausencia · 2 tardanzas');
    expect(attendanceKpi(kpis({ attendance: { rate: null, absences: 2, late: 1 } }))).toEqual({
      value: '—',
      helper: '2 ausencias · 1 tardanza',
    });
    expect(attendanceKpi(kpis({ attendance: null }))).toEqual({ value: '—', helper: 'Sin periodo activo' });
    expect(pendingKpi(kpis())).toEqual({ value: '3', helper: '1 vencida' });
    expect(pendingKpi(kpis({ pending: { total: 3, overdue: 2 } })).helper).toBe('2 vencidas');
    expect(pendingKpi(kpis({ pending: { total: 2, overdue: 0 } })).helper).toBe('Próximas dos semanas');
    expect(pendingKpi(kpis({ pending: { total: 0, overdue: 0 } })).helper).toBe('Nada pendiente');
    expect(balanceKpi(kpis(), 'USD', 'es')).toEqual({ value: '$100.00', helper: '$25.00 vencido' });
    expect(balanceKpi(kpis({ balance: { amount: 10, overdue: 0 } }), 'USD', 'es')?.helper).toBe('Sin pagos vencidos');
    expect(balanceKpi(kpis({ balance: { amount: 0, overdue: 0 } }), 'USD', 'es')?.helper).toBe('Al día con los pagos');
    expect(balanceKpi(kpis({ balance: null }), 'USD')).toBeNull();
  });

  it('writes numbers without a language as before', () => {
    expect(attendanceKpi(kpis()).value).toBe(
      new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 0 }).format(0.925),
    );
    const mx = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'USD' }).format(n);
    expect(balanceKpi(kpis(), 'USD')).toEqual({ value: mx(100), helper: `${mx(25)} vencido` });
  });
});
