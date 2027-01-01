import { Alert, Badge, Button, EmptyState, Formats, Icon, Skeleton, TimeAgoPipe } from '#/ui';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { channelKindText, CourseChannel, groupChannels, newCount } from './course-channels';
import { COURSE_TEXTS } from './i18n/course.texts';

/**
 * A course's channels for students and parents (ACA-001 FR .21): name and kind, the latest post and
 * its time, and the unread count. A row is a toggle that asks the course page to open that channel
 * inside its Canales tab (FR .26). `compact` is the Resumen card (FR .22): at most 3 open channels and
 * no empty state.
 */
@Component({
  selector: 'app-course-channels-list',
  imports: [Alert, Badge, Button, EmptyState, Icon, NgTemplateOutlet, Skeleton, TimeAgoPipe],
  template: `
    @if (error()) {
      <div uiAlert tone="danger" role="alert">
        <span>{{ t('channel.loadFailed') }}</span>
        <button uiButton variant="ghost" size="sm" type="button" (click)="retry.emit()">{{ t('retry') }}</button>
      </div>
    } @else if (loading()) {
      <div class="flex flex-col gap-3" aria-busy="true">
        @for (i of [1, 2]; track i) {
          <span uiSkeleton class="block h-12 w-full"></span>
        }
      </div>
    } @else if (shown().length) {
      @if (compact()) {
        <ul class="flex flex-col" [attr.aria-label]="t('channel.list')">
          @for (channel of shown(); track channel.id) {
            <li class="border-t border-line first:border-t-0">
              <ng-container *ngTemplateOutlet="rowTpl; context: { $implicit: channel }" />
            </li>
          }
        </ul>
      } @else {
        @if (groups().course.length) {
          <ul class="flex flex-col" [attr.aria-label]="t('channel.list')">
            @for (channel of groups().course; track channel.id) {
              <li class="border-t border-line first:border-t-0">
                <ng-container *ngTemplateOutlet="rowTpl; context: { $implicit: channel }" />
              </li>
            }
          </ul>
        }
        @if (groups().assignments.length) {
          <!-- FR-ACA-001.29 -->
          <h3
            id="assignment-channels"
            class="mt-4 mb-1 px-2 text-xs font-semibold text-ink-muted"
          >
            {{ t('channel.byAssignment') }}
          </h3>
          <ul class="flex flex-col" aria-labelledby="assignment-channels">
            @for (channel of groups().assignments; track channel.id) {
              <li class="border-t border-line first:border-t-0">
                <ng-container *ngTemplateOutlet="rowTpl; context: { $implicit: channel }" />
              </li>
            }
          </ul>
        }
      }
      <ng-template #rowTpl let-channel>
        <button
          type="button"
          class="flex w-full cursor-pointer items-start gap-3 rounded-box px-2 py-2.5 text-left hover:bg-surface-2"
          [class.bg-surface-2]="channel.id === selectedId()"
          [attr.aria-pressed]="channel.id === selectedId()"
          (click)="choose.emit(channel.id)"
        >
          <ui-icon
            [name]="
              channel.scope === 'ASSIGNMENT'
                ? 'clipboard-list'
                : channel.kind === 'announcements'
                  ? 'megaphone'
                  : 'message-circle'
            "
            class="mt-0.5 text-xl text-ink-muted"
          />
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline justify-between gap-2">
              <span class="truncate font-medium text-ink-strong">{{ channel.name }}</span>
              @if (channel.lastPostAt) {
                <span class="shrink-0 text-xs text-ink-muted">{{ channel.lastPostAt | timeAgo }}</span>
              }
            </span>
            <span class="block text-xs text-ink-muted">{{ kindText(channel) }}</span>
            <span class="flex items-center justify-between gap-2">
              <span class="truncate text-sm text-ink">{{ channel.lastPostPreview ?? t('channel.noPosts') }}</span>
              @if (channel.archived) {
                <span uiBadge size="sm">{{ t('channel.archived') }}</span>
              } @else if (channel.toAnswer) {
                <!-- FR-ACA-001.28: managers see what waits for them (members always get 0). -->
                <span uiBadge tone="new" size="sm">{{ t('channel.toAnswer', { count: channel.toAnswer }) }}</span>
              } @else if (channel.unread) {
                <span uiBadge tone="new" size="sm">{{ count(channel.unread) }}</span>
              }
            </span>
          </span>
        </button>
      </ng-template>
    } @else if (!compact()) {
      <lib-empty-state
        [title]="t('channel.none')"
        [description]="emptyDescription() ?? t('channel.emptyMember')"
        icon="message-circle"
      />
    }
  `,
})
export class CourseChannelsList {
  protected readonly formats = inject(Formats);
  protected readonly t = inject(I18n).area(COURSE_TEXTS);
  readonly channels = input<CourseChannel[]>([]);
  readonly loading = input(false);
  readonly error = input(false);
  /** The Resumen card (FR .22). */
  readonly compact = input(false);
  /** Students and parents wait for a teacher; managers create the first one (FR .27). */
  readonly emptyDescription = input<string>();
  /** The channel open beside the list (FR .26). */
  readonly selectedId = input<string | null>(null);
  readonly retry = output<void>();
  /** A row was chosen: open that channel (FR .26). */
  readonly choose = output<string>();

  protected readonly shown = computed(() =>
    this.compact()
      ? this.channels()
          .filter((c) => !c.archived)
          .slice(0, 3)
      : this.channels(),
  );
  /** FR-ACA-001.29: the tab groups course channels and assignment Q&A channels. */
  protected readonly groups = computed(() => groupChannels(this.channels()));
  protected count = (n: number) => newCount(n, this.t);
  protected kindText = (channel: CourseChannel) => channelKindText(channel, this.t, this.formats.current());
}
