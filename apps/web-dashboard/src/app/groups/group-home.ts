import { Alert, Button, Formats, Spinner } from '#/ui';
import type { ChannelDetail, ChannelSummary } from '@/shared';
import { HttpParams, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { loaded } from '../core/loaded';
import { isValidId } from '../core/validators';
import GroupSchedule from './group-schedule';
import { GROUPS_TEXTS } from './i18n/groups.texts';
import { weekDays } from './schedule-grid';
import { todayWord } from '../core/formatting';

/** An assignment due date of the group, as `GET /assignments/dates/by-school` returns it. */
interface DueDate {
  id: string;
  date: string;
  assignment: {
    id: string;
    title: string;
    course: { id: string; name: string };
    teacher: { firstName: string; fatherName: string } | null;
  };
}

const DAY_MS = 86_400_000;

/** Monday 00:00 of the week `date` is in; Saturday and Sunday look ahead to the coming week. */
export function weekStartOf(date: Date): Date {
  const day = date.getDay();
  const shift = day === 0 ? 1 : day === 6 ? 2 : 1 - day;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift);
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * A group's home: its weekly schedule (the same view staff edit it in), what is due this week and
 * the latest posts of the group's channel.
 */
@Component({
  selector: 'app-group-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Button, GroupSchedule, RouterLink, Spinner],
  template: `
    <div class="flex flex-col gap-6">
      <section [attr.aria-label]="t('overview.schedule')" class="rounded-2xl border border-line bg-surface-1 p-6">
        <app-group-schedule [id]="groupId()" [groupName]="groupName()" />
      </section>

      <div class="grid items-start gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="group-home-due"
          class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-1 p-6"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex flex-col gap-0.5">
              <h3 id="group-home-due" class="font-display text-lg font-medium text-ink-strong">
                {{ t('overview.due') }}
              </h3>
              <p class="text-sm text-ink-muted">{{ rangeLabel() }}</p>
            </div>
            <a class="text-sm font-semibold text-action hover:underline" routerLink="/assignments">{{ t('overview.all') }}</a>
          </div>
          @if (dueResource.isLoading() && !dueResource.hasValue()) {
            <div class="flex items-center gap-2 text-sm text-ink-muted">
              <span uiSpinner size="sm"></span>{{ t('loading') }}
            </div>
          } @else if (dueResource.error()) {
            <div uiAlert tone="danger" role="alert">
              <span>{{ t('overview.dueFailed') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="dueResource.reload()">
                {{ t('retry') }}
              </button>
            </div>
          } @else {
            <ul class="flex flex-col">
              @for (item of due(); track item.id) {
                <li class="border-b border-line last:border-b-0">
                  <a
                    class="-mx-2 flex justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-surface-0"
                    [routerLink]="['/assignments', item.assignment.id]"
                  >
                    <span class="flex min-w-0 flex-col gap-0.5">
                      <span class="truncate text-sm font-semibold text-ink-strong">{{ item.assignment.title }}</span>
                      <span class="truncate text-xs text-ink-muted">{{ item.course }} · {{ item.teacher }}</span>
                    </span>
                    <span
                      class="text-xs font-semibold whitespace-nowrap"
                      [class]="item.soon ? 'text-warning' : 'text-ink-muted'"
                      >{{ item.label }}</span
                    >
                  </a>
                </li>
              } @empty {
                <li class="py-2 text-sm text-ink-muted">{{ t('overview.nothingDue') }}</li>
              }
            </ul>
          }
        </section>

        <section
          aria-labelledby="group-home-channel"
          class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-1 p-6"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <h3 id="group-home-channel" class="font-display text-lg font-medium text-ink-strong">
                {{ t('overview.channel') }}
              </h3>
              @if (channel()?.unread; as unread) {
                <span class="rounded-full bg-new px-2 py-0.5 text-xs font-semibold text-new-content"
                  >{{ t(unread === 1 ? 'overview.newOne' : 'overview.newMany', { count: unread }) }}</span
                >
              }
            </div>
            @if (channel(); as ch) {
              <a
                class="text-sm font-semibold text-action hover:underline"
                [routerLink]="['/communication/channels', ch.id]"
                >{{ t('overview.open') }}</a
              >
            }
          </div>
          @if (channelsLoading()) {
            <div class="flex items-center gap-2 text-sm text-ink-muted">
              <span uiSpinner size="sm"></span>{{ t('loading') }}
            </div>
          } @else if (channelFailed()) {
            <div uiAlert tone="danger" role="alert">
              <span>{{ t('overview.channelFailed') }}</span>
              <button uiButton variant="ghost" size="sm" type="button" (click)="reloadChannel()">
                {{ t('retry') }}
              </button>
            </div>
          } @else if (channel()) {
            @for (post of posts(); track post.id) {
              <div class="flex gap-2.5">
                <span
                  class="mt-[7px] size-2 flex-none rounded-full"
                  [class]="post.unread ? 'bg-new' : 'bg-transparent'"
                  aria-hidden="true"
                ></span>
                <div class="flex min-w-0 flex-col gap-0.5">
                  <span class="line-clamp-3 text-sm leading-5 text-ink"
                    ><strong class="font-semibold text-ink-strong">{{ post.author }}:</strong> {{ post.body }}</span
                  >
                  <span class="text-xs text-ink-muted">{{ post.time }}</span>
                </div>
              </div>
            } @empty {
              <p class="text-sm text-ink-muted">{{ t('overview.noPosts') }}</p>
            }
          } @else {
            <p class="text-sm text-ink-muted">{{ t('overview.noChannel') }}</p>
          }
        </section>
      </div>
    </div>
  `,
})
export default class GroupHome {
  protected readonly formats = inject(Formats);
  protected readonly t = inject(I18n).area(GROUPS_TEXTS);
  readonly groupId = input.required<string>();
  readonly groupName = input('');
  readonly schoolId = input<string>();

  /** Set in the browser only, so server and client render the same markup. */
  protected readonly now = signal<Date | null>(null);

  /** Monday of this week. The clock ticks every minute; only a new week refetches what is due. */
  protected readonly weekStart = computed(() => weekStartOf(this.now() ?? new Date()), {
    equal: (a, b) => a.getTime() === b.getTime(),
  });

  protected readonly rangeLabel = computed(() => {
    const start = this.weekStart();
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 4);
    const formats = this.formats.current();
    return `${formats.dayMonth(start)} – ${formats.dayMonth(end)}`;
  });

  // ── Due this week ─────────────────────────────────────────────────────

  readonly dueResource = httpResource<DueDate[]>(
    () => {
      const schoolId = this.schoolId();
      if (!schoolId || !isValidId(this.groupId())) return undefined;
      const start = this.weekStart();
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, -1);
      return {
        url: '/api/v1/assignments/dates/by-school',
        params: new HttpParams()
          .set('schoolId', schoolId)
          .set('classGroupId', this.groupId())
          .set('startDate', start.toISOString())
          .set('endDate', end.toISOString()),
      };
    },
    { defaultValue: [] },
  );

  private dueLabel(date: Date) {
    const now = this.now();
    const formats = this.formats.current();
    const day = weekDays(formats)[(date.getDay() + 6) % 7].short;
    if (now && sameDay(date, now)) return { label: `${day} · ${todayWord(formats)}`, soon: true };
    if (now && sameDay(date, new Date(now.getTime() + DAY_MS))) return { label: `${day} · ${this.t('overview.tomorrow')}`, soon: true };
    return { label: `${day} ${date.getDate()}`, soon: false };
  }

  protected readonly due = computed(() =>
    (loaded(this.dueResource) ?? []).map((d) => {
      const date = new Date(d.date);
      const t = d.assignment.teacher;
      return {
        ...d,
        course: d.assignment.course.name,
        teacher: t ? `${t.firstName} ${t.fatherName}` : this.t('noTeacher'),
        ...this.dueLabel(date),
      };
    }),
  );

  // ── Group channel ─────────────────────────────────────────────────────

  readonly #channelsResource = httpResource<ChannelSummary[]>(() => '/api/v1/communication/channels', {
    defaultValue: [],
  });
  protected readonly channel = computed(
    () =>
      (loaded(this.#channelsResource) ?? []).find(
        (c) => c.scope === 'CLASS_GROUP' && c.classGroupId === this.groupId() && !c.archived,
      ) ?? null,
  );
  readonly #channelDetail = httpResource<ChannelDetail>(() => {
    const id = this.channel()?.id;
    return id ? `/api/v1/communication/channels/${id}` : undefined;
  });
  protected readonly channelsLoading = computed(
    () =>
      (this.#channelsResource.isLoading() && !this.#channelsResource.value().length && !this.channelFailed()) ||
      (this.#channelDetail.isLoading() && !this.#channelDetail.hasValue()),
  );
  /** A refusal means there is no channel for this person to read, so there is nothing to retry. */
  protected readonly channelFailed = computed(() =>
    [this.#channelsResource.error(), this.#channelDetail.error()].some(
      (error) => !!error && (error as { status?: number }).status !== 403,
    ),
  );

  protected reloadChannel() {
    this.#channelsResource.reload();
    this.#channelDetail.reload();
  }

  protected readonly posts = computed(() => {
    const posts = loaded(this.#channelDetail)?.posts ?? [];
    const now = this.now();
    const member = this.channel()?.role !== 'MANAGER';
    return [...posts]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 3)
      .map((p) => {
        const created = new Date(p.createdAt);
        return {
          id: p.id,
          body: p.body,
          author: p.author?.name ?? this.t('overview.school'),
          unread: member && !p.readAt,
          time:
            now && sameDay(created, now)
              ? this.formats.current().time(created)
              : this.formats.current().dayMonth(created),
        };
      });
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.now.set(new Date());
      const timer = setInterval(() => this.now.set(new Date()), 60_000);
      destroyRef.onDestroy(() => clearInterval(timer));
    });
  }
}
