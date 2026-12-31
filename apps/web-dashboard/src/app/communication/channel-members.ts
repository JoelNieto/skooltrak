import { Avatar, EmptyState, PageHeader, Skeleton, tableQuery, UiTab, UiTabCount, UiTabList, UiTableSearch, UiTabs } from '#/ui';
import { ChannelMember, ChannelMembers } from '@/shared';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { fold, reachSentence } from './channels-model';
import { CHANNELS_TEXTS, ChannelsT } from './i18n/channels.texts';

type MemberTab = 'all' | 'students' | 'parents';

/** FR-COM-005.22: *Estudiante · 6.° A* or *Acudiente de Ana, Beto*. */
export function memberLine(m: ChannelMember, t: ChannelsT): string {
  if (m.kind === 'STUDENT') return m.group ? t('person.studentOfGroup', { group: m.group }) : t('person.student');
  return m.children.length ? t('person.parentOf', { children: m.children.map((c) => c.name).join(', ') }) : t('person.parent');
}

/** The search matches the member's name or a child's name, ignoring case and accents. */
export function matchesMember(m: ChannelMember, term: string): boolean {
  const needle = fold(term.trim());
  if (!needle) return true;
  return [m.name, ...m.children.map((c) => c.name)].some((text) => fold(text).includes(needle));
}

/**
 * COM-005 FR .22: who a channel reaches now (students and parents with an account, the same people as
 * the reach counts), for its managers. Tabs *Todos*, *Estudiantes*, *Acudientes* with counts (a side the
 * channel doesn't address has none) and a search by name or child's name, both in the URL.
 */
@Component({
  selector: 'app-channel-members',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageHeader, Avatar, EmptyState, Skeleton, UiTableSearch, UiTabs, UiTabList, UiTab, UiTabCount],
  template: `
    <lib-page-header
      [breadcrumbs]="[
        { label: t('home'), link: '/' },
        { label: t('channels'), link: '/communication/channels' },
        { label: data()?.channelName ?? t('channel'), link: '/communication/channels/' + id() },
        { label: t('members') },
      ]"
      [title]="t('members')"
      [subtitle]="reach() ?? ''"
    />

    @if (members.error()) {
      <lib-empty-state
        [title]="t('membersPage.loadError')"
        [description]="t('checkConnection')"
        icon="circle-alert"
        color="warning"
        [actionLabel]="t('retry')"
        (action)="members.reload()"
      />
    } @else if (members.isLoading() && !data()) {
      <section class="overflow-hidden rounded-xl border border-line bg-surface-1" [attr.aria-label]="t('membersPage.loading')" aria-busy="true">
        <ul class="divide-y divide-line">
          @for (n of [1, 2, 3, 4, 5]; track n) {
            <li class="flex items-center gap-3 px-5 py-3.5">
              <span uiSkeleton class="block size-10 shrink-0 rounded-full"></span>
              <span class="flex flex-1 flex-col gap-2">
                <span uiSkeleton class="block h-4 w-48 rounded"></span>
                <span uiSkeleton class="block h-3 w-64 rounded"></span>
              </span>
            </li>
          }
        </ul>
      </section>
    } @else if (!everyone().length) {
      <lib-empty-state [title]="t('membersPage.none')" [description]="t('membersPage.noneHint')" icon="users-round" color="neutral" />
    } @else {
      <div class="mb-4 flex flex-wrap items-center gap-3">
        <ui-table-search [query]="query" [placeholder]="t('membersPage.searchPlaceholder')" [label]="t('membersPage.searchLabel')" class="min-w-64 flex-1 sm:max-w-sm" />
        <div uiTabs>
          <div uiTabList variant="pill" [selectedTab]="tab()" (selectedTabChange)="setTab($event)" [attr.aria-label]="t('membersPage.filterLabel')">
            @for (option of tabs(); track option.value) {
              <button uiTab [value]="option.value">
                {{ option.label }}
                <span uiTabCount>{{ option.count }}</span>
              </button>
            }
          </div>
        </div>
      </div>

      @if (!visible().length) {
        <lib-empty-state
          [title]="t('membersPage.noMatch', { term: query.term() })"
          [description]="t('membersPage.noMatchHint')"
          icon="search-x"
          color="neutral"
          [actionLabel]="t('clearSearch')"
          (action)="query.search.set('')"
        />
      } @else {
        <ul class="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface-1" data-testid="member-list">
          @for (m of visible(); track m.userId) {
            <li class="flex items-center gap-3 px-5 py-3.5">
              <ui-avatar [name]="m.name" [size]="40" />
              <span class="flex min-w-0 flex-col">
                <span class="type-label truncate text-ink-strong" data-testid="member-name">{{ m.name }}</span>
                <span class="truncate text-[13px] text-ink-muted" data-testid="member-line">{{ line(m) }}</span>
              </span>
            </li>
          }
        </ul>
      }
    }
  `,
})
export default class ChannelMembersPage {
  /** Route param on /communication/channels/:id/members. */
  readonly id = input.required<string>();
  protected readonly t = inject(I18n).area(CHANNELS_TEXTS);

  readonly members = httpResource<ChannelMembers>(() => `/api/v1/communication/channels/${this.id()}/members`);
  readonly data = computed(() => (this.members.hasValue() ? this.members.value() : null));

  readonly query = tableQuery({
    sort: { active: 'name', direction: 'asc' },
    filters: { tab: 'all' as string },
    debounce: 150,
    url: true,
  });

  readonly everyone = computed(() => [...(this.data()?.students ?? []), ...(this.data()?.parents ?? [])]);
  readonly reach = computed(() => {
    const d = this.data();
    return d ? reachSentence({ students: d.students?.length ?? null, parents: d.parents?.length ?? null }, this.t) : null;
  });

  /** A side the channel doesn't address has no tab. */
  readonly tabs = computed<{ value: MemberTab; label: string; count: number }[]>(() => {
    const d = this.data();
    return [
      { value: 'all', label: this.t('membersPage.all'), count: this.everyone().length },
      ...(d?.students ? [{ value: 'students' as const, label: this.t('membersPage.students'), count: d.students.length }] : []),
      ...(d?.parents ? [{ value: 'parents' as const, label: this.t('membersPage.parents'), count: d.parents.length }] : []),
    ];
  });
  readonly tab = computed<MemberTab>(() => {
    const value = this.query.filters.tab();
    return this.tabs().some((t) => t.value === value) ? (value as MemberTab) : 'all';
  });

  readonly visible = computed(() => {
    const d = this.data();
    const list = this.tab() === 'students' ? (d?.students ?? []) : this.tab() === 'parents' ? (d?.parents ?? []) : this.everyone();
    return list.filter((m) => matchesMember(m, this.query.term()));
  });

  protected line(m: ChannelMember) {
    return memberLine(m, this.t);
  }

  setTab(value: string | undefined) {
    this.query.filters.tab.set(value === 'students' || value === 'parents' ? value : 'all');
  }
}
