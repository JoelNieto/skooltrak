import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { UiField, UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { OptionGroup, OptionRow } from '#/ui/option-row';
import { Sheet, SheetFooter } from '#/ui/sheet';
import { composeReason, DirectConversationDetail, OTHER_REASON, pluralEs, REPORT_REASONS, REPORT_TEXT_MAX } from '@/shared';
import { Avatar, avatarColor } from '@/ui';
import { HttpClient } from '@angular/common/http';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, model, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Haptics } from '../core/haptics';
import { SchoolCrest } from '../schools/school-crest';
import { counterpartFace, Face, RowSchool } from './message-rows';
import { RowAvatar } from './row-avatar';
import { sendErrorText } from './send-error';

const date = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });

/**
 * COM-006 FR .14, BR .4 .6: *Detalles* of a direct conversation as a sheet over the conversation (no
 * route change). The counterpart's large avatar, name and label, *Sobre {hijo}* (avatar, group and
 * school), for staff *Tus cursos con …*, *Conversación* (who started it, how many messages),
 * *Horario de atención* when a parent writes to a teacher, and **Reportar conversación**, which unfolds
 * the report inside the same sheet (a local state, not a second sheet): the footer becomes *Cancelar* /
 * *Enviar reporte*; otherwise it is *Listo*. A parent's inbox conversation shows the school's crest and
 * name, never a handler (BR .2). The view owns `open`; this sheet sends `POST direct/:id/report` itself
 * and tells the view with `reported`.
 */
@Component({
  selector: 'mob-direct-details-sheet',
  imports: [Alert, Avatar, Badge, Button, Icon, OptionGroup, OptionRow, RowAvatar, SchoolCrest, Sheet, SheetFooter, UiField, UiInput],
  host: { class: 'contents' },
  template: `
    @let c = conversation();
    <ui-sheet title="Detalles" size="fit" [(open)]="open" (closed)="onClosed()">
      <div class="grid gap-4 px-4 pb-4" data-testid="details-content">
        <div class="grid justify-items-center gap-2 text-center">
          <mob-row-avatar class="face" [avatar]="face().avatar" [imageUrl]="face().imageUrl" />
          <h3 class="m-0 text-lg font-semibold wrap-anywhere text-ink-strong" data-testid="details-name">{{ name() }}</h3>
          @if (c.counterpartLabel) {
            <p class="m-0 text-sm wrap-anywhere text-ink-muted" data-testid="counterpart-label">{{ c.counterpartLabel }}</p>
          }
        </div>

        @if (c.student; as s) {
          <details open class="rounded-lg border border-line" data-testid="details-about">
            <summary class="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-ink-strong">Sobre {{ s.name }}</summary>
            <div class="grid gap-3 px-3 pb-3">
              <div class="flex items-center gap-3">
                <ui-avatar [name]="s.name" [src]="s.imageUrl ?? undefined" [color]="studentColor()" [size]="40" />
                <div class="min-w-0">
                  <p class="m-0 text-sm font-medium wrap-anywhere text-ink-strong" data-testid="details-child">{{ s.name }}</p>
                  @if (s.group) {
                    <p class="m-0 text-sm text-ink-muted" data-testid="details-group">{{ s.group }}</p>
                  }
                </div>
              </div>
              @if (school(); as sc) {
                <div class="flex items-center gap-2" data-testid="details-school">
                  <mob-school-crest class="school-crest" [name]="sc.name" [logoUrl]="sc.logoUrl" [primaryColor]="sc.primaryColor" />
                  <span class="min-w-0 text-sm wrap-anywhere text-ink-muted" data-testid="details-school-name">{{ sc.name }}</span>
                </div>
              }
              @if (c.studentCourses.length) {
                <p class="m-0 text-sm text-ink-muted" data-testid="student-courses">
                  Tus cursos con {{ s.name }}: {{ c.studentCourses.join(', ') }}
                </p>
              }
            </div>
          </details>
        }

        <details open class="rounded-lg border border-line" data-testid="details-conversation">
          <summary class="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-ink-strong">Conversación</summary>
          <div class="grid gap-1 px-3 pb-3 text-sm text-ink-muted">
            <p class="m-0" data-testid="started-by">{{ startedText() }} el {{ startedOn() }}</p>
            <p class="m-0" data-testid="message-count">{{ messagesText() }}</p>
          </div>
        </details>

        @if (showOfficeHours()) {
          <details open class="rounded-lg border border-line" data-testid="details-office-hours">
            <summary class="min-h-11 cursor-pointer px-3 py-3 text-sm font-semibold text-ink-strong">Horario de atención</summary>
            <p class="m-0 px-3 pb-3 text-sm wrap-anywhere text-ink-muted">{{ c.officeHours }}</p>
          </details>
        }

        @if (isReported()) {
          <span uiBadge tone="warning" class="justify-self-center" data-testid="details-reported"><ui-icon name="flag" /> Reportada</span>
        } @else {
          <button
            uiButton
            variant="danger"
            type="button"
            class="min-h-11 w-full"
            data-testid="report-open"
            aria-controls="direct-details-report"
            [attr.aria-expanded]="reporting()"
            (click)="toggleReport()"
          >
            <ui-icon name="flag" /> Reportar conversación
          </button>
          @if (reporting()) {
            <form #form id="direct-details-report" class="grid gap-4" data-testid="report-form" (submit)="$event.preventDefault()">
              <div class="-mx-4 grid">
                <p id="direct-details-what" class="m-0 px-4 pb-1 text-sm font-medium text-ink-strong">¿Qué pasó?</p>
                <div uiOptionGroup aria-labelledby="direct-details-what">
                  @for (r of reasons; track r) {
                    <ui-option-row mode="radio" [title]="r" [selected]="reason() === r" (click)="reason.set(r)" />
                  }
                </div>
              </div>
              <ui-field label="Cuéntanos más" [optional]="!needsText()" [required]="needsText()" [hint]="textHint()">
                <textarea
                  uiInput
                  rows="3"
                  name="text"
                  [attr.maxlength]="textMax"
                  [value]="text()"
                  (input)="text.set($any($event.target).value)"
                ></textarea>
              </ui-field>
              <p class="m-0 text-sm text-ink-muted">
                La administración podrá leer esta conversación mientras revisa el reporte. Queda registrado quién la abre.
              </p>
            </form>
          }
        }
      </div>

      <div uiSheetFooter>
        @if (reporting() && !isReported()) {
          @if (error(); as message) {
            <div uiAlert tone="danger" role="alert" class="mb-2" data-testid="report-error">
              <ui-icon name="circle-alert" />
              <span>{{ message }}</span>
            </div>
          }
          @if (offline()) {
            <p class="m-0 pb-2 text-sm text-ink-muted" data-testid="report-offline">
              Sin conexión: podrás hacerlo cuando vuelvas a tener señal.
            </p>
          }
          <div class="flex gap-2">
            <button uiButton variant="ghost" size="lg" type="button" class="min-h-12 flex-1" data-testid="report-cancel" (click)="fold()">
              Cancelar
            </button>
            <button
              uiButton
              variant="danger"
              size="lg"
              type="button"
              class="min-h-12 flex-1"
              data-testid="report-send"
              [loading]="sending()"
              [disabled]="!valid() || sending() || offline()"
              (click)="send()"
            >
              Enviar reporte
            </button>
          </div>
        } @else {
          <button uiButton variant="primary" size="lg" type="button" class="min-h-12 w-full" data-testid="details-done" (click)="open.set(false)">
            Listo
          </button>
        }
      </div>
    </ui-sheet>
  `,
  styles: `
    .face {
      --avatar-size: 4.5rem;
    }
    .school-crest {
      --crest-size: 1.5rem;
      border-radius: 0.375rem;
      font-size: 0.5625rem;
    }
  `,
})
export class DirectDetailsSheet {
  readonly #http = inject(HttpClient);
  readonly #haptics = inject(Haptics);
  readonly #injector = inject(Injector);

  readonly conversation = input.required<DirectConversationDetail>();
  /** The conversation's school (its crest and name), as the view resolves it for the row. */
  readonly school = input<RowSchool | null>(null);
  /** FR-MOB-005.16: sending waits for the connection, with the reason under it. */
  readonly offline = input(false);
  /** Whether the sheet is open; the view owns it. */
  readonly open = model(false);
  /** The report was saved; the view marks the conversation as reported. */
  readonly reported = output<void>();

  protected readonly reasons = REPORT_REASONS;
  protected readonly textMax = REPORT_TEXT_MAX;
  /** The report form is unfolded inside the sheet. */
  protected readonly reporting = signal(false);
  protected readonly reason = signal<string | null>(null);
  protected readonly text = signal('');
  protected readonly sending = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The conversation reported in this visit; the view's `reported` flag catches up. */
  readonly #sentFor = signal<string | null>(null);
  private readonly form = viewChild<ElementRef<HTMLElement>>('form');

  protected readonly isReported = computed(() => this.conversation().reported || this.#sentFor() === this.conversation().id);
  protected readonly needsText = computed(() => this.reason() === OTHER_REASON);
  protected readonly textHint = computed(() => `${this.text().length}/${REPORT_TEXT_MAX}`);
  protected readonly valid = computed(() => {
    const reason = this.reason();
    if (!reason) return false;
    if (this.text().length > REPORT_TEXT_MAX) return false;
    return reason !== OTHER_REASON || !!this.text().trim();
  });

  /** FR .3, BR .2: the counterpart's photo, or for a parent's inbox the school's crest, never a handler. */
  protected readonly face = computed<Face>(() => counterpartFace(this.conversation()));
  /** The inbox shows the school's name; the server already sends no handler's. */
  protected readonly name = computed(() => {
    const c = this.conversation();
    return c.kind === 'SCHOOL_INBOX' && c.side === 'PARENT' && c.school ? c.school.name : c.counterpart.name;
  });
  protected readonly studentColor = computed(() => {
    const s = this.conversation().student;
    return s ? avatarColor(s.color, s.id) : undefined;
  });
  protected readonly showOfficeHours = computed(() => {
    const c = this.conversation();
    return c.side === 'PARENT' && c.kind !== 'SCHOOL_INBOX' && !!c.officeHours;
  });
  protected readonly startedText = computed(() => {
    const c = this.conversation();
    if (c.startedBy === 'ME') return 'Iniciada por ti';
    return c.kind === 'SCHOOL_INBOX' && c.side === 'PARENT' ? 'Iniciada por la escuela' : `Iniciada por ${c.counterpart.name}`;
  });
  protected readonly startedOn = computed(() => date.format(new Date(this.conversation().startedAt)));
  protected readonly messagesText = computed(() => pluralEs(this.conversation().messageCount, 'mensaje', 'mensajes'));

  protected toggleReport(): void {
    if (this.reporting()) {
      this.fold();
      return;
    }
    this.reporting.set(true);
    // The first reason takes focus once the form is on screen (a radio group is one tab stop, so it is the way in).
    afterNextRender(() => this.form()?.nativeElement.querySelector<HTMLElement>('[role="radio"]')?.focus(), { injector: this.#injector });
  }

  /** *Cancelar*: back to the details, nothing kept. */
  protected fold(): void {
    this.reporting.set(false);
    this.reason.set(null);
    this.text.set('');
    this.error.set(null);
  }

  protected onClosed(): void {
    this.fold();
  }

  protected async send(): Promise<void> {
    const reason = this.reason();
    if (!reason || !this.valid() || this.sending() || this.offline()) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      const id = this.conversation().id;
      await firstValueFrom(this.#http.post(`/api/v1/communication/direct/${id}/report`, { reason: composeReason(reason, this.text()) }));
      this.#sentFor.set(id);
      this.#haptics.success();
      this.fold();
      this.reported.emit();
    } catch (e) {
      this.error.set(sendErrorText(e));
      this.#haptics.error();
    } finally {
      this.sending.set(false);
    }
  }
}
