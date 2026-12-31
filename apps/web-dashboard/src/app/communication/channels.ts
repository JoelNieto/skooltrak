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
import { I18n } from '../core/i18n/i18n';
import { ChannelsAttention } from './channels-attention';
import {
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
import { CHANNELS_TEXTS } from './i18n/channels.texts';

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
      [breadcrumbs]="[{ label: t('home'), link: '/' }, { label: t('channels') }]"
      [title]="t('channels')"
      [subtitle]="canCreate() ? t('list.managerSubtitle') : t('list.memberSubtitle')"
      [actionLabel]="canCreate() ? t('newChannel') : undefined"
      actionIcon="plus"
      (action)="create()"
    />

    @if (channels.error()) {
      <lib-empty-state
        [title]="t('list.loadError')"
        [description]="t('checkConnection')"
        icon="circle-alert"
        color="warning"
        [actionLabel]="t('retry')"
        (action)="channels.reload()"
      />
    } @else if (!channels.isLoading() && !all().length) {
      <lib-empty-state
        [title]="t('list.none')"
        [description]="canCreate() ? t('list.noneManagerHint') : t('list.noneMemberHint')"
        icon="megaphone"
        [actionLabel]="canCreate() ? t('newChannel') : undefined"
        (action)="create()"
      />
    } @else {
      <div class="mb-4 flex flex-wrap items-center gap-3">
        <ui-table-search [query]="query" [placeholder]="t('list.searchPlaceholder')" [label]="t('list.searchLabel')" class="min-w-64 flex-1 sm:max-w-sm" />
        <div uiTabs>
          <div uiTabList variant="pill" [selectedTab]="filter()" (selectedTabChange)="setFilter($event)" [attr.aria-label]="t('list.filterLabel')">
            @for (f of filters(); track f) {
              <button uiTab [value]="f">
                {{ filterLabel(f) }}
                @if (!channels.isLoading()) {
                  <span uiTabCount [tone]="f === 'toAnswer' && counts()[f] > 0 ? 'new' : 'neutral'">{{ counts()[f] }}</span>
                }
              </button>
            }
          </div>
        </div>
      </div>

      <div class="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div role="group" [attr.aria-label]="t('list.listLabel')" class="flex min-w-0 flex-1 flex-col gap-6" [attr.aria-busy]="channels.isLoading()">
          @if (channels.isLoading()) {
            <section class="overflow-hidden rounded-xl border border-line bg-surface-1" [attr.aria-label]="t('list.loading')">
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
                [title]="t('list.noMatch', { term: q })"
                [description]="t('list.noMatchHint')"
                icon="search-x"
                color="neutral"
                [actionLabel]="t('clearSearch')"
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
                  <span class="text-sm text-ink-muted">{{ t(group.items.length === 1 ? 'count.channelsOne' : 'count.channelsMany', { count: group.items.length }) }}</span>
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
                              <span uiBadge tone="new" size="sm">{{ t('count.unread', { count: c.unread }) }}</span>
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
                            {{ c.lastPostPreview ?? t('list.noPosts') }}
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
                              {{ t('count.toAnswer', { count: c.toAnswer }) }}
                            </span>
                          }
                          @if (c.role === 'MANAGER' && filter() === 'unconfirmed' && c.unconfirmedPosts > 0) {
                            <span class="text-[13px] text-ink-muted">
                              {{ t(c.unconfirmedPosts === 1 ? 'count.unconfirmedOne' : 'count.unconfirmedMany', { count: c.unconfirmedPosts }) }}
                            </span>
                          }
                          @if (c.role === 'MANAGER' && c.lastPost; as last) {
                            @if (last.stats.audience > 0) {
                              <span class="flex w-full min-w-40 flex-col gap-1 sm:w-full">
                                <span class="text-xs text-ink-muted">
                                  {{ t('receipt.readOf', { count: last.stats.read, total: last.stats.audience }) }}
                                  @if (last.requiresConfirmation) {
                                    · <span class="text-success">{{ t('receipt.confirmedCount', { count: last.stats.confirmed }) }}</span>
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
          <aside class="w-full lg:w-80 lg:shrink-0" [attr.aria-label]="t('list.attention')">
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
  protected readonly t = inject(I18n).area(CHANNELS_TEXTS);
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
  readonly groups = computed(() => groupChannels(this.visible(), this.t));

  readonly emptyTitle = computed(() => this.t(`empty.${this.filter()}`));
  readonly emptyHint = computed(() => this.t(`empty.${this.filter()}Hint`));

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

  protected filterLabel(filter: ChannelFilter) {
    return this.t(`filter.${filter}`);
  }

  setFilter(value: string | undefined) {
    this.query.filters.filter.set(isChannelFilter(value) ? value : 'all');
  }

  meta(c: ChannelSummary) {
    return metaText(c, this.withSchool(), this.t);
  }

  when(iso: string | null) {
    return whenText(iso, this.formats.current());
  }

  closes(c: ChannelSummary) {
    return closesText(c, this.formats.current(), this.t);
  }

  /** "Tú" for the caller's own post; the author's name for others. */
  lastAuthor(c: ChannelSummary): string | null {
    const author = c.lastPostAuthor;
    if (!author) return null;
    return author.id === this.#auth.meId() ? this.t('you') : author.name;
  }

  closedLabel(c: ChannelSummary) {
    return c.scope === 'ASSIGNMENT' && c.closesAt && new Date(c.closesAt) <= new Date() ? this.t('closed') : this.t('archived');
  }

  meterLabel(last: ChannelLastPost) {
    const { read, audience: total, confirmed } = last.stats;
    return last.requiresConfirmation
      ? this.t('receipt.readAndConfirmed', { read, total, confirmed })
      : this.t('receipt.readOf', { count: read, total });
  }

  create() {
    this.#router.navigate(['/communication/channels/new']);
  }
}
