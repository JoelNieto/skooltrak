import {
  Badge,
  ChannelTile,
  EmptyState,
  Meter,
  PageHeader,
  Skeleton,
  tableQuery,
  UiTab,
  UiTabCount,
  UiTabList,
  UiTableSearch,
  UiTabs,
  Formats,
} from '#/ui';
import { ChannelAttention, ChannelLastPost, ChannelSummary } from '@/shared';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import Auth from '../auth/auth';
import { ChannelsAttention } from './channels-attention';
import {
  CHANNEL_FILTER_LABELS,
  ChannelFilter,
  closesText,
  filterCounts,
  groupChannels,
  inFilter,
  isChannelFilter,
  managesAny,
  matchesSearch,
  metaText,
  spansOrganizations,
  whenText,
} from './channels-model';

/**
 * COM-005 FR .10–.12: the caller's channels grouped by level, with search, the segmented filter and
 * rich rows (COM-003 FR .11 listed them by role before). Search and filter live in the URL
 * (`?search=mat&filter=archived`) like the other lists. Managers also get the attention panel
 * beside the list (FR .13), below it on narrow screens.
 */
@Component({
  selector: 'app-channels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeader,
    RouterLink,
    Badge,
    ChannelsAttention,
    ChannelTile,
    EmptyState,
    Meter,
    Skeleton,
    UiTableSearch,
    UiTabs,
    UiTabList,
    UiTab,
    UiTabCount,
  ],
  template: `
    <lib-page-header
      [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Canales' }]"
      title="Canales"
      [subtitle]="
        canCreate()
          ? 'Avisos para tus cursos y grupos. Mira quién los leyó y responde lo pendiente.'
          : 'Avisos de tu escuela, tus grupos y tus cursos.'
      "
      [actionLabel]="canCreate() ? 'Nuevo canal' : undefined"
      actionIcon="plus"
      (action)="create()"
    />

    @if (channels.error()) {
      <lib-empty-state
        title="No se pudieron cargar los canales"
        description="Revisa tu conexión e inténtalo de nuevo."
        icon="circle-alert"
        color="warning"
        actionLabel="Reintentar"
        (action)="channels.reload()"
      />
    } @else if (!channels.isLoading() && !all().length) {
      <lib-empty-state
        title="Aún no hay canales"
        [description]="canCreate() ? 'Crea el primero para tu curso o grupo.' : 'Cuando tu escuela publique avisos, aparecerán aquí.'"
        icon="megaphone"
        [actionLabel]="canCreate() ? 'Nuevo canal' : undefined"
        (action)="create()"
      />
    } @else {
      <div class="mb-4 flex flex-wrap items-center gap-3">
        <ui-table-search [query]="query" placeholder="Buscar canal, grupo o curso" label="Buscar canal" class="min-w-64 flex-1 sm:max-w-sm" />
        <div uiTabs>
          <div uiTabList variant="pill" [selectedTab]="filter()" (selectedTabChange)="setFilter($event)" aria-label="Filtrar canales">
            @for (f of filters(); track f) {
              <button uiTab [value]="f">
                {{ filterLabels[f] }}
                @if (!channels.isLoading()) {
                  <span uiTabCount [tone]="f === 'toAnswer' && counts()[f] > 0 ? 'new' : 'neutral'">{{ counts()[f] }}</span>
                }
              </button>
            }
          </div>
        </div>
      </div>

      <div class="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div role="group" aria-label="Lista de canales" class="flex min-w-0 flex-1 flex-col gap-6" [attr.aria-busy]="channels.isLoading()">
          @if (channels.isLoading()) {
            <section class="overflow-hidden rounded-xl border border-line bg-surface-1" aria-label="Cargando canales">
              <ul class="divide-y divide-line">
                @for (n of [1, 2, 3, 4]; track n) {
                  <li class="flex items-start gap-4 px-5 py-4">
                    <span uiSkeleton class="block size-11 shrink-0 rounded-xl"></span>
                    <span class="flex flex-1 flex-col gap-2">
                      <span uiSkeleton class="block h-4 w-48 rounded"></span>
                      <span uiSkeleton class="block h-3 w-2/3 rounded"></span>
                      <span uiSkeleton class="block h-3 w-1/2 rounded"></span>
                    </span>
                  </li>
                }
              </ul>
            </section>
          } @else if (!groups().length) {
            @if (query.term(); as q) {
              <lib-empty-state
                [title]="'Ningún canal coincide con «' + q + '»'"
                description="Prueba con otro nombre, grupo o curso."
                icon="search-x"
                color="neutral"
                actionLabel="Limpiar búsqueda"
                (action)="query.search.set('')"
              />
            } @else {
              <lib-empty-state [title]="emptyTitle()" [description]="emptyHint()" [icon]="filter() === 'archived' ? 'archive' : 'circle-check'" color="neutral" />
            }
          } @else {
            @for (group of groups(); track group.scope) {
              <section class="overflow-hidden rounded-xl border border-line bg-surface-1" [attr.aria-labelledby]="'group-' + group.scope">
                <header class="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                  <h2 [id]="'group-' + group.scope" class="type-heading-md text-ink-strong">{{ group.title }}</h2>
                  <span class="text-sm text-ink-muted">{{ group.items.length === 1 ? '1 canal' : group.items.length + ' canales' }}</span>
                </header>
                <ul class="divide-y divide-line">
                  @for (c of group.items; track c.id) {
                    <li>
                      <a
                        [routerLink]="['/communication/channels', c.id]"
                        class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 px-5 py-4 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:grid-cols-[auto_minmax(0,1fr)_11rem]"
                      >
                        <ui-channel-tile [scope]="c.scope" [targetName]="c.targetName" [courseColor]="c.courseColor" [courseIcon]="c.courseIcon" />

                        <span class="flex min-w-0 flex-col gap-1.5">
                          <span class="flex flex-wrap items-center gap-2">
                            <span class="type-label text-base text-ink-strong">{{ c.name }}</span>
                            @if (c.assignmentKey) {
                              <span class="rounded-full bg-action-subtle px-2 py-0.5 font-mono text-xs text-primary">{{ c.assignmentKey }}</span>
                            }
                            @if (c.role === 'MEMBER' && c.unread > 0) {
                              <span uiBadge tone="new" size="sm">{{ c.unread }} sin leer</span>
                            }
                            @if (c.archived) {
                              <span uiBadge size="sm">{{ closedLabel(c) }}</span>
                            }
                          </span>
                          <span class="text-[13px] text-ink-muted">{{ meta(c) }}</span>
                          <span class="truncate text-sm text-ink">
                            @if (lastAuthor(c); as author) {
                              <span class="text-ink-muted">{{ author }}:</span>
                            }
                            {{ c.lastPostPreview ?? 'Sin publicaciones todavía' }}
                          </span>
                        </span>

                        <span class="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:col-start-3 sm:flex-col sm:items-end sm:gap-2 sm:text-right">
                          @if (c.lastPostAt) {
                            <time class="text-[13px] text-ink-muted" [attr.datetime]="c.lastPostAt">{{ when(c.lastPostAt) }}</time>
                          }
                          @if (c.role === 'MANAGER' && c.toAnswer > 0) {
                            <!-- COM-003 FR .19: managers see what waits for their answer. -->
                            <span class="inline-flex items-center gap-1.5 text-[13px] font-semibold text-new-text">
                              <span class="size-2 rounded-full bg-new" aria-hidden="true"></span>
                              {{ c.toAnswer }} por responder
                            </span>
                          }
                          @if (c.role === 'MANAGER' && filter() === 'unconfirmed' && c.unconfirmedPosts > 0) {
                            <span class="text-[13px] text-ink-muted">
                              {{ c.unconfirmedPosts === 1 ? '1 aviso sin confirmar' : c.unconfirmedPosts + ' avisos sin confirmar' }}
                            </span>
                          }
                          @if (c.role === 'MANAGER' && c.lastPost; as last) {
                            @if (last.stats.audience > 0) {
                              <span class="flex w-full min-w-40 flex-col gap-1 sm:w-full">
                                <span class="text-xs text-ink-muted">
                                  Leído {{ last.stats.read }} de {{ last.stats.audience }}
                                  @if (last.requiresConfirmation) {
                                    · <span class="text-success">Confirmado {{ last.stats.confirmed }}</span>
                                  }
                                </span>
                                <ui-meter [value]="last.stats.read" [max]="last.stats.audience" [label]="meterLabel(last)" [showLabel]="false" tone="action" />
                              </span>
                            }
                          }
                          @if (closes(c); as closing) {
                            <span uiBadge tone="warning" size="sm">{{ closing }}</span>
                          }
                        </span>
                      </a>
                    </li>
                  }
                </ul>
              </section>
            }
          }
        </div>
        @if (showAttention()) {
          <!-- FR .13: below the list under 1024 px, beside it from there. -->
          <aside class="w-full lg:w-80 lg:shrink-0" aria-label="Por atender">
            <app-channels-attention
              [data]="attentionData()"
              [loading]="attentionLoading()"
              (viewAll)="setFilter('toAnswer')"
            />
          </aside>
        }
      </div>
    }
  `,
})
export default class Channels {
  protected readonly formats = inject(Formats);
  #auth = inject(Auth);
  #router = inject(Router);

  readonly channels = httpResource<ChannelSummary[]>(() => '/api/v1/communication/channels', { defaultValue: [] });
  /** FR .13: only for people who manage a channel; an error just hides the panel. */
  readonly attention = httpResource<ChannelAttention>(() => (this.manager() ? '/api/v1/communication/channels/attention?take=3' : undefined));
  readonly attentionData = computed(() => (this.attention.hasValue() ? this.attention.value() : null));
  readonly attentionLoading = computed(() => this.manager() && this.attention.isLoading() && !this.attention.hasValue());
  /** No empty column: the aside is there while loading and when something needs attention. */
  readonly showAttention = computed(() => {
    const a = this.attentionData();
    return this.attentionLoading() || (!!a && (a.toAnswer.items.length > 0 || a.unconfirmed.length > 0));
  });
  readonly all = computed(() => (this.channels.hasValue() ? this.channels.value() : []));
  readonly canCreate = computed(() => this.#auth.hasPermission('COMMUNICATION_CHANNELS') && !this.#auth.isParent() && !this.#auth.isStudent());

  /** Search and filter in the URL (`search`, `filter`), like the other lists; the sort and page are unused here. */
  readonly query = tableQuery({
    sort: { active: 'lastPostAt', direction: 'desc' },
    filters: { filter: 'all' as string },
    debounce: 150,
    url: true,
  });
  readonly filterLabels = CHANNEL_FILTER_LABELS;

  /** FR .11: *Por responder* and *Falta confirmar* are for people who manage at least one channel. */
  readonly manager = computed(() => managesAny(this.all()));
  readonly filters = computed<ChannelFilter[]>(() => (this.manager() ? ['all', 'toAnswer', 'unconfirmed', 'archived'] : ['all', 'archived']));
  /** The URL's filter when it is valid for this caller, else *Todos*. */
  readonly filter = computed<ChannelFilter>(() => {
    const value = this.query.filters.filter();
    return isChannelFilter(value) && (this.filters() as string[]).includes(value) ? value : 'all';
  });
  readonly counts = computed(() => filterCounts(this.all()));
  readonly withSchool = computed(() => spansOrganizations(this.all()));

  readonly visible = computed(() => this.all().filter((c) => inFilter(c, this.filter()) && matchesSearch(c, this.query.term())));
  readonly groups = computed(() => groupChannels(this.visible()));

  readonly emptyTitle = computed(() => {
    switch (this.filter()) {
      case 'toAnswer':
        return 'Nada por responder';
      case 'unconfirmed':
        return 'Todo confirmado';
      case 'archived':
        return 'No hay canales archivados';
      default:
        return 'No hay canales activos';
    }
  });
  readonly emptyHint = computed(() => {
    switch (this.filter()) {
      case 'toAnswer':
        return 'Ya contestaste todas las respuestas de tus canales.';
      case 'unconfirmed':
        return 'Todos los avisos recientes que piden confirmación están confirmados.';
      case 'archived':
        return 'Los canales archivados y los que ya cerraron aparecen aquí.';
      default:
        return 'Los canales archivados o cerrados están en «Archivados».';
    }
  });

  constructor() {
    // The panel follows the list: when the list reloads, so does it.
    let seen: ChannelSummary[] | null = null;
    effect(() => {
      const list = this.channels.hasValue() ? this.channels.value() : null;
      untracked(() => {
        if (seen && list && list !== seen && this.manager()) this.attention.reload();
        seen = list ?? seen;
      });
    });
  }

  setFilter(value: string | undefined) {
    this.query.filters.filter.set(isChannelFilter(value) ? value : 'all');
  }

  meta(c: ChannelSummary) {
    return metaText(c, this.withSchool());
  }

  when(iso: string | null) {
    return whenText(iso, this.formats.current());
  }

  closes(c: ChannelSummary) {
    return closesText(c, this.formats.current());
  }

  /** "Tú" for the caller's own post; the author's name for others. */
  lastAuthor(c: ChannelSummary): string | null {
    const author = c.lastPostAuthor;
    if (!author) return null;
    return author.id === this.#auth.meId() ? 'Tú' : author.name;
  }

  closedLabel(c: ChannelSummary) {
    return c.scope === 'ASSIGNMENT' && c.closesAt && new Date(c.closesAt) <= new Date() ? 'Cerrado' : 'Archivado';
  }

  meterLabel(last: ChannelLastPost) {
    const read = `Leído ${last.stats.read} de ${last.stats.audience}`;
    return last.requiresConfirmation ? `${read} · Confirmado ${last.stats.confirmed}` : read;
  }

  create() {
    this.#router.navigate(['/communication/channels/new']);
  }
}
