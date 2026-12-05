import { Badge, BadgeTone } from '#/ui/badge';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { assignmentTypeOf, HomeWorkItem, HomeWorkStatus } from '@/shared';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** One child's assignment on Inicio. `child` is set when the list mixes children. */
export interface AgendaItem {
  item: HomeWorkItem;
  studentId: string;
  child: string | null;
}

export type AgendaGroupKey = 'overdue' | 'today' | 'tomorrow' | 'week';

export interface AgendaGroup {
  key: AgendaGroupKey;
  label: string;
  items: AgendaItem[];
}

const LABELS: Record<AgendaGroupKey, string> = {
  overdue: 'Vencidas',
  today: 'Hoy',
  tomorrow: 'Mañana',
  week: 'Esta semana',
};

/** Done, or nothing left to do: Tareas has these, Inicio doesn't. */
const SETTLED: ReadonlySet<HomeWorkStatus> = new Set(['ENTREGADO', 'CALIFICADA', 'EXENTA']);

/** The phone's calendar day, as a comparable number (local midnight). */
function dayOf(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function addDays(day: number, n: number): number {
  const d = new Date(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/**
 * FR-MOB-003.22: the pending work Inicio shows, under *Vencidas*, *Hoy*, *Mañana* and *Esta semana*
 * (through Sunday). Handed-in, graded and exempt work, past work that isn't overdue and work after
 * this week are left to Tareas. *Mañana* always holds tomorrow's work, even on a Sunday. Each group
 * runs by due time; empty groups are left out.
 */
export function agendaGroups(items: AgendaItem[], now: Date): AgendaGroup[] {
  const today = dayOf(now);
  const tomorrow = addDays(today, 1);
  // getDay(): Sunday 0 … Saturday 6; the week ends on Sunday.
  const sunday = addDays(today, (7 - now.getDay()) % 7);
  const buckets: Record<AgendaGroupKey, AgendaItem[]> = { overdue: [], today: [], tomorrow: [], week: [] };

  for (const entry of items) {
    const { status, dueAt } = entry.item;
    if (SETTLED.has(status)) continue;
    if (status === 'VENCIDA') {
      buckets.overdue.push(entry);
      continue;
    }
    const day = dayOf(new Date(dueAt));
    if (day < today) continue;
    if (day === today) buckets.today.push(entry);
    else if (day === tomorrow) buckets.tomorrow.push(entry);
    else if (day <= sunday) buckets.week.push(entry);
  }

  const byDue = (a: AgendaItem, b: AgendaItem) => Date.parse(a.item.dueAt) - Date.parse(b.item.dueAt);
  return (Object.keys(buckets) as AgendaGroupKey[])
    .filter((key) => buckets[key].length)
    .map((key) => ({ key, label: LABELS[key], items: buckets[key].sort(byDue) }));
}

const time = new Intl.DateTimeFormat('es', { hour: 'numeric', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('es', { weekday: 'long' });
const shortDay = new Intl.DateTimeFormat('es', { weekday: 'short', day: 'numeric', month: 'short' });

/** When it is due, in the words of its group: "venció lun, 1 dic", "11:59 p. m.", "viernes". */
export function agendaWhen(key: AgendaGroupKey, dueAt: string): string {
  const due = new Date(dueAt);
  switch (key) {
    case 'overdue':
      return `venció ${shortDay.format(due)}`;
    case 'today':
    case 'tomorrow':
      return `vence ${time.format(due)}`;
    case 'week':
      return `vence el ${weekday.format(due)}`;
  }
}

/**
 * MOB-003-S15, FR-MOB-003.22: Inicio's *Tareas*: what has to be handed in, overdue first, through
 * the end of this week. Each row opens the assignment; *Ver todas* opens Tareas.
 */
@Component({
  selector: 'mob-work-agenda',
  imports: [Badge, EmptyState, Icon, RouterLink],
  template: `
    <section class="section" aria-labelledby="agenda-h" data-testid="home-work">
      <div class="head">
        <h2 class="h" id="agenda-h">Tareas</h2>
        <a class="all tap" routerLink="/tareas" [queryParams]="studentId() ? { child: studentId() } : {}" data-testid="home-work-all">
          Ver todas <ui-icon name="chevron-right" />
        </a>
      </div>

      @for (g of groups(); track g.key) {
        <div class="group" role="group" [attr.aria-label]="g.label">
          <h3 class="gh" [class.late]="g.key === 'overdue'">{{ g.label }}</h3>
          <ul class="rows" role="list">
            @for (e of g.items; track e.studentId + e.item.assignmentId) {
              <li>
                <a class="row" [routerLink]="['/courses', e.studentId, e.item.course.id, 'assignments', e.item.assignmentId]">
                  <span class="row-main">
                    <span class="row-over">
                      @if (e.child) {
                        <span class="who">{{ e.child }}</span> ·
                      }
                      {{ e.item.course.name }}
                    </span>
                    <span class="row-title">{{ e.item.title }}</span>
                    <span class="row-sub type-num" [class.late]="g.key === 'overdue'">{{ when(g.key, e.item.dueAt) }}</span>
                  </span>
                  <span uiBadge size="sm" [tone]="typeTone(e.item)">{{ typeLabel(e.item) }}</span>
                  <ui-icon name="chevron-right" class="chev" />
                </a>
              </li>
            }
          </ul>
        </div>
      } @empty {
        <lib-empty-state
          title="Nada pendiente esta semana"
          description="Las tareas por entregar de esta semana aparecerán aquí."
          icon="calendar-check"
          color="success"
        />
      }
    </section>
  `,
  styles: `
    .section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .h {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
    }
    .all {
      display: inline-flex;
      align-items: center;
      gap: 0.125rem;
      min-height: 2.75rem;
      color: var(--ui-action);
      font-size: 0.875rem;
      font-weight: 500;
      text-decoration: none;
    }
    .group {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .gh {
      margin: 0.25rem 0 0;
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: var(--ui-ink-muted);
    }
    .gh.late {
      color: var(--color-error);
    }
    .rows {
      list-style: none;
      margin: 0 -1rem;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .rows li + li {
      border-top: 1px solid var(--ui-line);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 4rem;
      padding: 0.75rem 1rem;
      color: inherit;
      text-decoration: none;
    }
    .row-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.0625rem;
    }
    .row-over,
    .row-title,
    .row-sub {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .row-over {
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .who {
      font-weight: 600;
      color: var(--ui-ink-strong);
    }
    .row-title {
      font-size: 0.9375rem;
      font-weight: 600;
    }
    .row-sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .row-sub.late {
      color: var(--color-error);
    }
    .chev {
      flex: none;
      color: var(--ui-ink-muted);
    }
  `,
})
export class WorkAgenda {
  readonly items = input.required<AgendaItem[]>();
  /** The focused child, for *Ver todas*; none on Todos (Tareas opens on the remembered child). */
  readonly studentId = input<string | null>(null);
  /** The moment the groups are counted from (a stand-in in tests). */
  readonly now = input<Date>(new Date());

  protected readonly groups = computed(() => agendaGroups(this.items(), this.now()));

  protected when(key: AgendaGroupKey, dueAt: string): string {
    return agendaWhen(key, dueAt);
  }
  protected typeLabel(item: HomeWorkItem): string {
    return assignmentTypeOf(item).label;
  }
  protected typeTone(item: HomeWorkItem): BadgeTone {
    return assignmentTypeOf(item).tone as BadgeTone;
  }
}
