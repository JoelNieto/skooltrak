import { Avatar, Badge, Button, Icon, Formats } from '#/ui';
import { dateText, DirectConversationDetail } from '@/shared';
import { Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { counterpartFace, isSchoolStaff, studentFace } from './direct-faces';
import { DIRECT_TEXTS } from './i18n/direct.texts';

/** FR .7: the panel remembers whether it was open, per user. */
const STORAGE_BASE = 'skooltrak.direct.details';

/** The stored choice of this user, or `null` when there is none (or storage is unavailable). */
export function readDetailsOpen(userId: string | null | undefined): boolean | null {
  if (!userId) return null;
  try {
    const stored = localStorage.getItem(`${STORAGE_BASE}.${userId}`);
    return stored === '1' ? true : stored === '0' ? false : null;
  } catch {
    return null;
  }
}

export function writeDetailsOpen(userId: string | null | undefined, open: boolean): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${STORAGE_BASE}.${userId}`, open ? '1' : '0');
  } catch {
    // Storage unavailable: the choice lasts for this visit only.
  }
}

/**
 * COM-006 FR .7: what *Detalles* shows, in the side panel (≥ 1024 px) and in the sheet below it: the
 * counterpart's large avatar, name and label, the folding sections (`<details>`) and *Reportar
 * conversación*. A parent's inbox conversation shows the school's crest, never a handler (BR .2).
 */
@Component({
  selector: 'app-direct-details',
  imports: [Avatar, Badge, Button, Icon],
  template: `
    @let c = conversation();
    <div class="grid gap-4 p-4" data-testid="details-content">
      <div class="flex flex-col items-center gap-2 text-center">
        <ui-avatar [name]="face().name" [src]="face().src" [color]="face().color" [shape]="face().shape" [size]="64" />
        <h3 class="wrap-anywhere text-lg font-semibold text-ink-strong" data-testid="details-name">{{ name() }}</h3>
        @if (c.counterpartLabel) {
          <p class="wrap-anywhere text-sm text-ink-muted" data-testid="counterpart-label">{{ c.counterpartLabel }}</p>
        }
      </div>

      @if (c.student; as s) {
        <details open class="rounded-lg border border-line" data-testid="details-about">
          <summary class="cursor-pointer px-3 py-2 text-sm font-semibold text-ink-strong">{{ t('details.about') }}</summary>
          <div class="grid gap-2 px-3 pb-3">
            <div class="flex items-center gap-3">
              <ui-avatar [name]="studentFaceOf(s).name" [src]="studentFaceOf(s).src" [color]="studentFaceOf(s).color" [size]="40" />
              <div class="min-w-0">
                <p class="wrap-anywhere text-sm font-medium text-ink-strong">{{ s.name }}</p>
                @if (s.group) {
                  <p class="text-sm text-ink-muted">{{ s.group }}</p>
                }
              </div>
            </div>
            @if (c.studentCourses.length) {
              <p class="text-sm text-ink-muted" data-testid="student-courses">
                {{ t('details.yourCourses', { name: s.name, courses: c.studentCourses.join(', ') }) }}
              </p>
            }
          </div>
        </details>
      }

      <details open class="rounded-lg border border-line" data-testid="details-conversation">
        <summary class="cursor-pointer px-3 py-2 text-sm font-semibold text-ink-strong">{{ t('details.conversation') }}</summary>
        <div class="grid gap-1 px-3 pb-3 text-sm text-ink-muted">
          <p data-testid="started-by">{{ startedText() }}</p>
          <p data-testid="message-count">{{ messagesText() }}</p>
        </div>
      </details>

      @if (showOfficeHours()) {
        <details open class="rounded-lg border border-line" data-testid="details-office-hours">
          <summary class="cursor-pointer px-3 py-2 text-sm font-semibold text-ink-strong">{{ t('officeHours') }}</summary>
          <p class="wrap-anywhere px-3 pb-3 text-sm text-ink-muted">{{ c.officeHours }}</p>
        </details>
      }

      @if (c.reported) {
        <span uiBadge tone="warning" class="justify-self-center" data-testid="details-reported"><ui-icon name="flag" /> {{ t('reported') }}</span>
      } @else {
        <button uiButton variant="danger" type="button" class="w-full" data-testid="report-open" (click)="report.emit()">
          <ui-icon name="flag" /> {{ t('reportConversation') }}
        </button>
      }
    </div>
  `,
})
export class DirectDetails {
  protected readonly formats = inject(Formats);
  protected readonly t = inject(I18n).area(DIRECT_TEXTS);
  readonly conversation = input.required<DirectConversationDetail>();
  /** The caller chose *Reportar conversación*. */
  readonly report = output<void>();

  protected readonly studentFaceOf = studentFace;
  protected readonly face = computed(() => counterpartFace(this.conversation()));
  /** The inbox shows the school, not the handler's name (the server already sends the school's). */
  protected readonly name = computed(() => {
    const c = this.conversation();
    return isSchoolStaff(c.counterpart) && c.school ? c.school.name : c.counterpart.name;
  });
  protected readonly showOfficeHours = computed(() => {
    const c = this.conversation();
    return c.side === 'PARENT' && c.kind !== 'SCHOOL_INBOX' && !!c.officeHours;
  });
  protected readonly startedText = computed(() => {
    const c = this.conversation();
    const date = dateText(c.startedAt, this.formats.language());
    if (c.startedBy === 'ME') return this.t('details.startedByYou', { date });
    return isSchoolStaff(c.counterpart)
      ? this.t('details.startedBySchool', { date })
      : this.t('details.startedBy', { name: c.counterpart.name, date });
  });
  protected readonly messagesText = computed(() => {
    const count = this.conversation().messageCount;
    return this.t(count === 1 ? 'details.messagesOne' : 'details.messagesMany', { count });
  });
}
