import { HomeWorkItem, HomeWorkStatus } from '@/shared';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AgendaItem, agendaGroups, agendaWhen, WorkAgenda } from './work-agenda';

/** MOB-003-S15: Inicio puts the week's work up front. */
// Thursday 3 December 2026, 10:00 on the phone; the week ends on Sunday the 6th.
const NOW = new Date(2026, 11, 3, 10, 0);
const at = (day: number, hour = 23, minute = 59) => new Date(2026, 11, day, hour, minute).toISOString();

let seq = 0;
function entry(dueAt: string, status: HomeWorkStatus = 'PENDIENTE', child: string | null = null): AgendaItem {
  seq += 1;
  const item: HomeWorkItem = {
    assignmentId: `a${seq}`,
    title: `Tarea ${seq}`,
    type: 'HOMEWORK',
    course: { id: 'm', name: 'Matemáticas 7° E2E', subjectName: 'Matemáticas' },
    dueAt,
    status,
    score: null,
  };
  return { item, studentId: 'ana', child };
}

const ids = (g: { items: AgendaItem[] }) => g.items.map((e) => e.item.assignmentId);

describe('agendaGroups (FR-MOB-003.22)', () => {
  it('@FR-MOB-003.22 sorts pending work into Vencidas, Hoy, Mañana and Esta semana, and leaves out later weeks', () => {
    const overdue = entry(at(1), 'VENCIDA');
    const today = entry(at(3));
    const tomorrow = entry(at(4));
    const sunday = entry(at(6, 20));
    const nextMonday = entry(at(7, 8));
    const groups = agendaGroups([nextMonday, sunday, tomorrow, today, overdue], NOW);
    expect(groups.map((g) => g.label)).toEqual(['Vencidas', 'Hoy', 'Mañana', 'Esta semana']);
    expect(groups.map(ids)).toEqual([[overdue.item.assignmentId], [today.item.assignmentId], [tomorrow.item.assignmentId], [sunday.item.assignmentId]]);
  });

  it('@FR-MOB-003.22 leaves handed-in, graded and exempt work, and past work that isn’t overdue, to Tareas', () => {
    const groups = agendaGroups(
      [entry(at(4), 'ENTREGADO'), entry(at(4), 'CALIFICADA'), entry(at(5), 'EXENTA'), entry(at(2), 'PENDIENTE')],
      NOW,
    );
    expect(groups).toEqual([]);
  });

  it('orders each group by due time and drops empty groups', () => {
    const late = entry(at(5, 18));
    const early = entry(at(6, 8));
    const earlier = entry(at(5, 8));
    const groups = agendaGroups([early, late, earlier], NOW);
    expect(groups.map((g) => g.key)).toEqual(['week']);
    expect(ids(groups[0])).toEqual([earlier, late, early].map((e) => e.item.assignmentId));
  });

  it('on a Sunday, Mañana still holds Monday’s work but the rest of next week waits', () => {
    const sunday = new Date(2026, 11, 6, 9, 0);
    const monday = entry(at(7));
    const tuesday = entry(at(8));
    const groups = agendaGroups([monday, tuesday], sunday);
    expect(groups.map((g) => g.key)).toEqual(['tomorrow']);
    expect(ids(groups[0])).toEqual([monday.item.assignmentId]);
  });

  it('says when, in the words of its group', () => {
    expect(agendaWhen('overdue', at(1))).toMatch(/^venció mar/);
    expect(agendaWhen('today', at(3, 23, 59))).toMatch(/^vence 23:59|^vence 11:59/);
    expect(agendaWhen('week', at(5))).toBe('vence el sábado');
  });
});

describe('WorkAgenda (FR-MOB-003.22)', () => {
  function render(items: AgendaItem[], studentId: string | null = null) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(WorkAgenda);
    fixture.componentRef.setInput('items', items);
    fixture.componentRef.setInput('studentId', studentId);
    fixture.componentRef.setInput('now', NOW);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('@FR-MOB-003.22 names the child on a mixed list, and each row opens its assignment', () => {
    const e = entry(at(4), 'PENDIENTE', 'Beto');
    const el = render([e]);
    const row = el.querySelector<HTMLAnchorElement>('li a');
    expect(row?.textContent).toContain('Beto');
    expect(row?.textContent).toContain('Matemáticas');
    expect(row?.textContent).not.toContain('7° E2E');
    expect(row?.getAttribute('href')).toBe(`/courses/ana/m/assignments/${e.item.assignmentId}`);
    expect(el.querySelector('[data-testid="home-work-all"]')?.getAttribute('href')).toBe('/tareas');
  });

  it('@FR-DSG-001.10 reads the kind as text before when it is due, with no chip', () => {
    const e = entry(at(3));
    e.item.type = 'EXAM';
    const el = render([e]);
    const row = el.querySelector<HTMLAnchorElement>('li a');
    expect(row?.querySelector('.row-sub')?.textContent?.trim()).toBe(`Examen · ${agendaWhen('today', e.item.dueAt)}`);
    expect(row?.querySelector('[uiBadge], .badge')).toBeNull();
    expect(el.querySelector('ul')?.classList.contains('inset-list')).toBe(true);
  });

  it('@FR-MOB-003.22 says when nothing is pending, and Ver todas opens the focused child’s Tareas', () => {
    const el = render([entry(at(4), 'ENTREGADO')], 'ana');
    expect(el.textContent).toContain('Nada pendiente esta semana');
    expect(el.querySelector('[data-testid="home-work-all"]')?.getAttribute('href')).toBe('/tareas?child=ana');
  });
});
