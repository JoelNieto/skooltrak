import { Avatar, Badge, Button, Icon, Formats } from '#/ui';
import { dateText, DirectConversationDetail, pluralEs } from '@/shared';
import { Component, computed, DestroyRef, inject, input, output, signal, Signal } from '@angular/core';
import { counterpartFace, isSchoolStaff, studentChip, studentFace } from './direct-faces';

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

/** A `matchMedia` query as a signal. Call it in an injection context. */
export function mediaQuery(query: string): Signal<boolean> {
  const mq = typeof window !== 'undefined' ? window.matchMedia?.(query) : undefined;
  const matches = signal(mq?.matches ?? false);
  if (mq) {
    const onChange = (e: MediaQueryListEvent) => matches.set(e.matches);
    mq.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
  }
  return matches.asReadonly();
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
          <summary class="cursor-pointer px-3 py-2 text-sm font-semibold text-ink-strong">Sobre</summary>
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
                Tus cursos con {{ s.name }}: {{ c.studentCourses.join(', ') }}
              </p>
            }
          </div>
        </details>
      }

      <details open class="rounded-lg border border-line" data-testid="details-conversation">
        <summary class="cursor-pointer px-3 py-2 text-sm font-semibold text-ink-strong">Conversación</summary>
        <div class="grid gap-1 px-3 pb-3 text-sm text-ink-muted">
          <p data-testid="started-by">{{ startedText() }} el {{ startedOn() }}</p>
          <p data-testid="message-count">{{ messagesText() }}</p>
        </div>
      </details>

      @if (showOfficeHours()) {
        <details open class="rounded-lg border border-line" data-testid="details-office-hours">
          <summary class="cursor-pointer px-3 py-2 text-sm font-semibold text-ink-strong">Horario de atención</summary>
          <p class="wrap-anywhere px-3 pb-3 text-sm text-ink-muted">{{ c.officeHours }}</p>
        </details>
      }

      @if (c.reported) {
        <span uiBadge tone="warning" class="justify-self-center" data-testid="details-reported"><ui-icon name="flag" /> Reportada</span>
      } @else {
        <button uiButton variant="danger" type="button" class="w-full" data-testid="report-open" (click)="report.emit()">
          <ui-icon name="flag" /> Reportar conversación
        </button>
      }
    </div>
  `,
})
export class DirectDetails {
  protected readonly formats = inject(Formats);
  readonly conversation = input.required<DirectConversationDetail>();
  /** The caller chose *Reportar conversación*. */
  readonly report = output<void>();

  protected readonly studentFaceOf = studentFace;
  protected readonly chip = studentChip;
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
  protected readonly startedOn = computed(() => dateText(this.conversation().startedAt, this.formats.language()));
  protected readonly startedText = computed(() => {
    const c = this.conversation();
    if (c.startedBy === 'ME') return 'Iniciada por ti';
    return isSchoolStaff(c.counterpart) ? 'Iniciada por la escuela' : `Iniciada por ${c.counterpart.name}`;
  });
  protected readonly messagesText = computed(() => pluralEs(this.conversation().messageCount, 'mensaje', 'mensajes'));
}
