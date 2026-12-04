import { ParentChildHomeResponse } from '@/shared';
import { summaryTiles, upcomingWork } from './child-detail';

function home(overrides: Partial<ParentChildHomeResponse> = {}): ParentChildHomeResponse {
  return {
    student: { id: 'ana', name: 'Ana E2E', firstName: 'Ana', classGroup: null, school: { id: 's', name: 'Colegio E2E' } },
    currencyCode: 'USD',
    alerts: [],
    kpis: {
      average: { value: 4, max: 5, delta: null, previousPeriodName: null },
      attendance: { rate: 0.95, absences: 1, late: 0 },
      pending: { total: 2, overdue: 1 },
      balance: { amount: 285, overdue: 0 },
    },
    work: [
      { assignmentId: 'essay', title: 'Ensayo', type: 'HOMEWORK', course: { id: 'm', name: 'Matemáticas' }, dueAt: '2026-12-02T12:00:00Z', status: 'VENCIDA', score: null },
      { assignmentId: 'task', title: 'Tarea', type: 'HOMEWORK', course: { id: 'm', name: 'Matemáticas' }, dueAt: '2026-12-07T12:00:00Z', status: 'PENDIENTE', score: null },
    ],
    recentGrades: [],
    messages: [],
    ...overrides,
  } as ParentChildHomeResponse;
}

const overdueAlert = { kind: 'OVERDUE_WORK', tone: 'warning', title: 'Tarea vencida', detail: '', action: { label: 'Ver tareas', link: '/tareas' } } as const;

describe('Inicio, one child, says each thing once (MOB-003-S10)', () => {
  it('@FR-MOB-003.17 leaves overdue work out of the upcoming list when an alert already says it', () => {
    expect(upcomingWork(home({ alerts: [overdueAlert] })).map((w) => w.assignmentId)).toEqual(['task']);
  });

  it('@FR-MOB-003.17 lists everything when there is no overdue-work alert', () => {
    expect(upcomingWork(home()).map((w) => w.assignmentId)).toEqual(['essay', 'task']);
  });

  it('@FR-MOB-003.17 has no balance tile, and leads each tile with its value', () => {
    const tiles = summaryTiles(home());
    expect(tiles.map((t) => t.label)).toEqual(['Promedio del periodo', 'Asistencia', 'Entregas pendientes']);
    expect(tiles[0]).toMatchObject({ value: '4.0', suffix: '/ 5.0', helper: '', numeric: true });
    expect(tiles[1]).toMatchObject({ value: expect.stringMatching(/^95\s?%/), numeric: true });
    expect(tiles[2]).toMatchObject({ value: '2', helper: '1 vencida' });
  });

  it('@FR-MOB-003.17 says "Sin registros" when the period has no attendance records', () => {
    const tiles = summaryTiles(home({ kpis: { ...home().kpis, attendance: { rate: null, absences: 0, late: 0 } } }));
    expect(tiles[1]).toMatchObject({ value: 'Sin registros', numeric: false });
  });

  it('keeps the comparison with the previous period', () => {
    const kpis = { ...home().kpis, average: { value: 4, max: 5, delta: -0.3, previousPeriodName: 'I Trimestre' } };
    expect(summaryTiles(home({ kpis }))[0].helper).toBe('−0.3 vs I Trimestre');
  });
});
