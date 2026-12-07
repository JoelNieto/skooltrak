import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { ParentChildHomeResponse, ParentChildrenResponse } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { resolveAppLink } from '../core/app-links';
import { openExternal, webAppLink } from '../core/external-link';
import { MySchools } from '../core/my-schools';
import { HomeBar } from '../family/home-bar';
import { Session } from '../core/session';
import { AttentionItem, AttentionList, inAppAlert } from './attention-list';
import { ChildDetail } from './child-detail';
import { ALL_CHILDREN, HomeSelection } from './home-selection';
import { ChildSwitcherPill } from './child-switcher-sheet';
import { ListSkeleton } from '../core/list-skeleton';
import { refreshable } from '../core/screen-refresh';
import { AgendaItem, WorkAgenda } from './work-agenda';

const SELECTION_KEY = 'skooltrak.home.selection';
const DANGER_FIRST = { danger: 0, warning: 1 } as const;

/** One child's home in the combined view, or the failure to load it. */
type ChildResult = { studentId: string; name: string; home: ParentChildHomeResponse | null };

/**
 * MOB-003-S01: the guardian's Inicio.
 * - **Todos los hijos** (the default, FR .1): every child's "Requiere tu atención" alerts in one
 *   list, each labelled with the child and the school (BR-MOB-003.6).
 * - One child (FR .2): what the web parent home shows for that child.
 * The choice is remembered on the phone (FR .3). Focusing a child at another school makes that
 * school active, so the screen shows its branding (FR-MOB-001.7).
 */
@Component({
  selector: 'mob-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Alert,
    AttentionList,
    Button,
    ChildDetail,
    ChildSwitcherPill,
    EmptyState,
    ListSkeleton,
    HomeBar,
    Icon,
    RouterLink,
    Skeleton,
    WorkAgenda,
  ],
  template: `
    <mob-home-bar />
    <div class="page" data-testid="family-home">
      <h1 class="title">{{ greeting() }}</h1>

      @if (children.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudieron cargar tus hijos.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="children.reload()">Reintentar</button>
        </div>
      } @else if (children.value(); as data) {
        @if (data.children.length === 0) {
          <div class="mx">
            <lib-empty-state
              title="Sin hijos vinculados"
              description="Vincula a tus hijos desde la web con su código de matrícula para ver su progreso."
              icon="users"
            />
          </div>
        } @else {
          <mob-child-switcher-sheet
            [children]="data.children"
            [selected]="selection()"
            [showAll]="true"
            [showAlerts]="true"
            (choose)="select($event)"
          />

          <div class="mx body">
            @if (selection() === all) {
              <section class="section" aria-label="Requiere tu atención · Todos">
                <h2 class="h inset-head">
                  Requiere tu atención
                  @if (allAlerts().length) {
                    <span class="count type-num" data-testid="attention-count">{{ allAlerts().length }}</span>
                  }
                </h2>
                @if (combined.status() === 'loading') {
                  <mob-list-skeleton label="Cargando alertas" />
                } @else {
                  @for (failed of failedChildren(); track failed.studentId) {
                    <div uiAlert tone="danger" data-testid="child-error">
                      <ui-icon name="circle-alert" />
                      <span>No se pudo cargar la información de {{ failed.name }}.</span>
                      <button uiButton variant="ghost" size="sm" type="button" (click)="combined.reload()">
                        Reintentar
                      </button>
                    </div>
                  }
                  @if (allAlerts().length) {
                    <mob-attention-list [items]="allAlerts()" (open)="openWeb($event)" />
                  } @else if (!failedChildren().length) {
                    <lib-empty-state
                      title="Todo al día"
                      description="Ninguno de tus hijos tiene ausencias, tareas vencidas, notas bajas ni pagos pendientes."
                      icon="circle-check-big"
                      color="success"
                    />
                  }
                }
              </section>
              @if (combined.value()) {
                <mob-work-agenda [items]="allWork()" />
              }
            } @else {
              @if (child.error()) {
                <div uiAlert tone="danger">
                  <ui-icon name="circle-alert" />
                  <span>No se pudo cargar la información de tu hijo.</span>
                  <button uiButton variant="ghost" size="sm" type="button" (click)="child.reload()">Reintentar</button>
                </div>
              } @else if (child.value(); as home) {
                <a
                  class="shortcut"
                  routerLink="/schedule"
                  [queryParams]="{ child: selection() }"
                  data-testid="schedule-link"
                >
                  <ui-icon name="calendar-clock" />
                  <span>Horario de clases</span>
                  <ui-icon name="chevron-right" class="chev" />
                </a>
                <mob-child-detail [home]="home" (open)="openWeb($event)" />
              } @else {
                <div class="skeletons" aria-busy="true" aria-label="Cargando">
                  <div uiSkeleton class="block h-20 w-full"></div>
                  <div uiSkeleton class="block h-32 w-full"></div>
                </div>
              }
            }
          </div>
        }
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando">
          <div uiSkeleton class="block h-14 w-full"></div>
          <div uiSkeleton class="block h-24 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding-top: 0.5rem;
    }
    .title {
      margin: 0 1rem;
      font-family: var(--font-display);
      font-size: 1.5rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .shortcut {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-height: 3.25rem;
      padding: 0.75rem 1rem;
      margin-inline: -1rem;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      color: inherit;
      font-weight: 600;
      text-decoration: none;
    }
    .shortcut > span {
      flex: 1;
    }
    .shortcut .chev {
      color: var(--ui-ink-muted);
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .h {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
    }
    .count {
      display: inline-grid;
      place-items: center;
      min-width: 1.375rem;
      height: 1.375rem;
      padding: 0 0.375rem;
      border-radius: 9999px;
      background: var(--color-error);
      color: var(--color-error-content, #fff);
      font-size: 0.75rem;
      font-weight: 700;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class Home {
  readonly #http = inject(HttpClient);
  readonly #session = inject(Session);
  readonly #schools = inject(MySchools);
  readonly #router = inject(Router);
  protected readonly all = ALL_CHILDREN;

  protected readonly children = rxResource({
    stream: () => this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
  });

  /** FR .3: the remembered choice while that child is still linked, else Todos. */
  protected readonly selection = linkedSignal<HomeSelection>(() => {
    const remembered = this.#readSelection();
    const list = this.children.value()?.children ?? [];
    return remembered && list.some((c) => c.studentId === remembered) ? remembered : ALL_CHILDREN;
  });

  protected readonly greeting = computed(() => {
    const name = this.children.value()?.firstName;
    return name ? `Hola, ${name}` : 'Hola';
  });

  /** FR .1: each child's home, loaded side by side; one failing doesn't hide the others. */
  protected readonly combined = rxResource({
    params: () => {
      const list = this.children.value()?.children;
      return this.selection() === ALL_CHILDREN && list?.length ? list : undefined;
    },
    stream: ({ params: list }) =>
      forkJoin(
        list.map((c) =>
          this.#http.get<ParentChildHomeResponse>(`/api/v1/home/parent/child/${c.studentId}`).pipe(
            map((home): ChildResult => ({ studentId: c.studentId, name: c.name, home })),
            catchError(() => of<ChildResult>({ studentId: c.studentId, name: c.name, home: null })),
          ),
        ),
      ),
  });

  protected readonly failedChildren = computed(() => (this.combined.value() ?? []).filter((r) => !r.home));

  protected readonly allAlerts = computed<AttentionItem[]>(() => {
    const results = this.combined.value() ?? [];
    // DSG-001-S03: the school only helps when the children are not all in one.
    const several = new Set(results.flatMap((r) => (r.home ? [r.home.student.school.id] : []))).size > 1;
    return results
      .flatMap((r, colorIndex) =>
        (r.home?.alerts ?? []).map((alert) => ({
          alert: inAppAlert(alert, r.studentId),
          child: {
            name: r.home?.student.name ?? r.name,
            colorIndex,
            ...(several && r.home ? { school: r.home.student.school.name } : {}),
          },
        })),
      )
      .sort((a, b) => DANGER_FIRST[a.alert.tone] - DANGER_FIRST[b.alert.tone]);
  });

  /** FR-MOB-003.22: every child's work, each row naming its child when there are several. */
  protected readonly allWork = computed<AgendaItem[]>(() => {
    const results = this.combined.value() ?? [];
    const several = results.length > 1;
    return results.flatMap((r) =>
      (r.home?.work ?? []).map((item) => ({
        item,
        studentId: r.studentId,
        child: several ? (r.home?.student.firstName ?? r.name) : null,
      })),
    );
  });

  protected readonly child = rxResource({
    params: () => (this.selection() === ALL_CHILDREN ? undefined : this.selection()),
    stream: ({ params: studentId }) =>
      this.#http.get<ParentChildHomeResponse>(`/api/v1/home/parent/child/${studentId}`),
  });

  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.children, this.combined, this.child);
    // FR-MOB-001.7: a focused child's screen belongs to that child's school.
    effect(() => {
      const selected = this.selection();
      if (selected === ALL_CHILDREN) return;
      const school = this.#schools.schools().find((s) => s.children.some((c) => c.id === selected));
      if (school && this.#schools.active()?.id !== school.id) {
        void this.#schools.choose(school).catch(() => undefined);
      }
    });
  }

  protected select(selection: HomeSelection): void {
    this.selection.set(selection);
    this.#writeSelection(selection);
  }

  /**
   * Channels and direct conversations open in the app (MOB-003-S02); other destinations open the web
   * page until their screens arrive (MOB-004 will resolve every supported link).
   */
  protected openWeb(link: string): void {
    const inApp = resolveAppLink(link);
    if (inApp) {
      void this.#router.navigate(inApp.route, inApp.queryParams ? { queryParams: inApp.queryParams } : {});
      return;
    }
    void openExternal(webAppLink(link));
  }

  #key(): string | null {
    const userId = this.#session.user()?.id;
    return userId ? `${SELECTION_KEY}.${userId}` : null;
  }

  #readSelection(): string | null {
    const key = this.#key();
    if (!key) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  #writeSelection(selection: HomeSelection): void {
    const key = this.#key();
    if (!key) return;
    try {
      localStorage.setItem(key, selection);
    } catch {
      // Storage unavailable: Inicio opens on Todos next time.
    }
  }
}
