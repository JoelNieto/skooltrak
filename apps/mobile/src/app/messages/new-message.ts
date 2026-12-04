import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { EmptyState } from '#/ui/empty-state';
import { UiField, UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { DirectConversationDetail, DirectInboxSchool, DirectTeacher, ParentChildrenResponse } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { catchError, firstValueFrom, of } from 'rxjs';
import { Session } from '../core/session';
import { ChildSwitcher } from '../home/child-switcher';
import { sendErrorText } from './send-error';
import { ThreadBar } from './thread-bar';
import { Haptics } from '../core/haptics';

/** Inicio's remembered child: *Escribir* starts on it (FR-MOB-003.3). */
const HOME_KEY = 'skooltrak.home.selection';

type Recipient = { kind: 'teacher'; userId: string } | { kind: 'school'; schoolId: string };

/**
 * MOB-003-S03, FR-MOB-003.14: *Escribir*, as on the web (COM-004). The guardian picks the child, then
 * one of the child's teachers who accept parent messages (COM-004 FR .1, BR .12) or *Personal de la
 * escuela* when the child's school has a handler (FR .7, BR .4), and writes; the school also needs a
 * category and a subject. Sending opens the conversation (COM-004 FR .2: an existing one with the
 * same teacher and child is reopened). A failure keeps everything typed and says why (BR-MOB-003.9).
 */
@Component({
  selector: 'mob-new-message',
  imports: [Alert, Button, Chip, ChildSwitcher, EmptyState, Icon, Skeleton, ThreadBar, UiField, UiInput],
  template: `
    <div class="page" data-testid="new-message">
      <mob-thread-bar heading="Nuevo mensaje" />

      @if (children.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudieron cargar tus hijos.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="children.reload()">Reintentar</button>
        </div>
      } @else if (children.value(); as data) {
        @if (!data.children.length) {
          <div class="mx">
            <lib-empty-state
              title="Sin hijos vinculados"
              description="Vincula a tus hijos desde la web para escribir a sus docentes."
              icon="users"
            />
          </div>
        } @else {
          @if (data.children.length > 1) {
            <section class="step" aria-labelledby="about">
              <h2 class="h mx" id="about">¿Sobre quién?</h2>
              <mob-child-switcher
                [children]="data.children"
                [selected]="child() ?? ''"
                [showAll]="false"
                [showAlerts]="false"
                (choose)="child.set($event)"
              />
            </section>
          }

          <section class="step mx" aria-labelledby="to">
            <h2 class="h" id="to">¿A quién?</h2>
            @if (teachers.error()) {
              <div uiAlert tone="danger">
                <ui-icon name="circle-alert" />
                <span>No se pudieron cargar los docentes.</span>
                <button uiButton variant="ghost" size="sm" type="button" (click)="teachers.reload()">Reintentar</button>
              </div>
            } @else if (teachers.value() && schools.value()) {
              <ul class="options" role="list" aria-label="Destinatarios">
                <!-- COM-004 FR .7, BR .4: offered only once the school has a handler. -->
                @for (sch of schools.value(); track sch.id) {
                  <li>
                    <button
                      type="button"
                      class="option"
                      data-testid="to-school"
                      [attr.aria-pressed]="isSchool(sch)"
                      (click)="recipient.set({ kind: 'school', schoolId: sch.id })"
                    >
                      <span class="option-icon" aria-hidden="true"><ui-icon name="school" /></span>
                      <span class="option-main">
                        <span class="option-title">Personal de la escuela · {{ sch.name }}</span>
                        <span class="option-sub">Pagos, documentos, horarios, transporte…</span>
                      </span>
                      @if (isSchool(sch)) {
                        <ui-icon name="circle-check" class="picked" />
                      }
                    </button>
                  </li>
                }
                @for (t of teachers.value(); track t.userId) {
                  <li>
                    <button
                      type="button"
                      class="option"
                      [attr.aria-pressed]="isTeacher(t)"
                      (click)="recipient.set({ kind: 'teacher', userId: t.userId })"
                    >
                      <span class="option-icon initials" aria-hidden="true">{{ initials(t.name) }}</span>
                      <span class="option-main">
                        <span class="option-title">{{ t.name }}</span>
                        @if (teaches(t); as what) {
                          <span class="option-sub">{{ what }}</span>
                        }
                        @if (t.officeHours) {
                          <span class="option-sub hours"><ui-icon name="clock" /> {{ t.officeHours }}</span>
                        }
                      </span>
                      @if (isTeacher(t)) {
                        <ui-icon name="circle-check" class="picked" />
                      }
                    </button>
                  </li>
                } @empty {
                  @if (!schools.value()?.length) {
                    <li class="none">Por ahora no hay docentes ni personal de la escuela a quien escribir sobre este hijo.</li>
                  }
                }
              </ul>
            } @else {
              <div class="skeletons" aria-busy="true" aria-label="Cargando destinatarios">
                <div uiSkeleton class="block h-16 w-full"></div>
                <div uiSkeleton class="block h-16 w-full"></div>
              </div>
            }
          </section>

          @if (recipient(); as to) {
            <form class="step mx" aria-labelledby="write" (submit)="submit($event)">
              <h2 class="h" id="write">Tu mensaje</h2>
              @if (to.kind === 'school') {
                <!-- COM-004 FR .7, .16: the category is required. -->
                <div role="group" aria-label="Categoría" class="categories">
                  @for (k of categories(); track k.id) {
                    <button uiChip type="button" [pressed]="categoryId() === k.id" (click)="categoryId.set(k.id)">{{ k.name }}</button>
                  }
                </div>
                <ui-field label="Asunto">
                  <input
                    uiInput
                    name="subject"
                    maxlength="120"
                    placeholder="Por ejemplo: Certificado de notas"
                    [value]="subject()"
                    (input)="subject.set($any($event.target).value)"
                  />
                </ui-field>
              }
              <ui-field label="Mensaje">
                <textarea
                  uiInput
                  name="body"
                  rows="4"
                  maxlength="5000"
                  placeholder="Escribe tu mensaje…"
                  [value]="body()"
                  (input)="body.set($any($event.target).value)"
                ></textarea>
              </ui-field>
              @if (to.kind === 'teacher') {
                <!-- COM-004 FR .6: what to expect; informational only. -->
                <p class="hint">
                  {{ teacher()?.officeHours ? 'Horario de atención: ' + teacher()?.officeHours : 'Los docentes responden en horario escolar.' }}
                </p>
              }
              @if (failed()) {
                <div uiAlert tone="danger" role="alert">
                  <ui-icon name="circle-alert" />
                  <span>{{ failed() }}</span>
                </div>
              }
              @if (connectivity.offline()) {
                <p class="offline-note" data-testid="offline-note">{{ offlineAction }}</p>
              }
              <button
                uiButton
                variant="primary"
                type="submit"
                class="send"
                [loading]="sending()"
                [disabled]="!canSend() || sending() || connectivity.offline()"
              >
                <ui-icon name="send" /> Enviar
              </button>
            </form>
          }
        }
      } @else {
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando">
          <div uiSkeleton class="block h-14 w-full"></div>
          <div uiSkeleton class="block h-16 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .mx {
      margin: 0 1rem;
    }
    .step {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .h {
      margin-top: 0;
      margin-bottom: 0;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .options {
      list-style: none;
      margin: 0 -1rem;
      padding: 0;
      border-block: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
    }
    .options > li + li {
      border-top: 1px solid var(--ui-line);
    }
    .option {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.625rem 1rem;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
    }
    .option[aria-pressed='true'] {
      background: var(--ui-action-subtle);
    }
    .option:focus-visible {
      outline: 2px solid var(--ui-action);
      outline-offset: -2px;
    }
    .option-icon {
      flex: none;
      width: 2.5rem;
      height: 2.5rem;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      background: var(--ui-action-subtle);
      color: var(--ui-action);
      font-size: 1.25rem;
    }
    .initials {
      background: var(--ui-surface-2);
      color: var(--ui-ink-strong);
      font-size: 0.875rem;
      font-weight: 600;
    }
    .option-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .option-title {
      font-size: 0.9375rem;
      line-height: 1.25rem;
      font-weight: 600;
    }
    .option-sub {
      font-size: 0.75rem;
      line-height: 1.125rem;
      color: var(--ui-ink-muted);
    }
    .hours {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
    }
    .picked {
      flex: none;
      font-size: 1.25rem;
      color: var(--ui-action);
    }
    .categories {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }
    .none {
      padding: 0.75rem 1rem;
    }
    .none,
    .offline-note,
    .hint {
      margin: 0;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .send {
      min-height: 3rem;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class NewMessage {
  readonly #http = inject(HttpClient);
  readonly #haptics = inject(Haptics);
  readonly #router = inject(Router);
  readonly #session = inject(Session);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  /**
   * Presets from the address (`?forChild=&toTeacher=&about=`), e.g. *Escribir* on an assignment
   * (MOB-003-S08): the child, the teacher (their user id) and what the message is about.
   */
  readonly forChild = input<string | undefined>();
  readonly toTeacher = input<string | undefined>();
  readonly about = input<string | undefined>();

  protected readonly children = rxResource({
    stream: () => this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
  });

  /** Inicio's child while still linked; else the home's default; else the first. */
  protected readonly child = linkedSignal<string | null>(() => {
    const data = this.children.value();
    const list = data?.children ?? [];
    if (!list.length) return null;
    const linked = (id: string | null | undefined) => (id && list.some((c) => c.studentId === id) ? id : null);
    return linked(this.forChild()) ?? linked(this.#remembered()) ?? linked(data?.defaultStudentId) ?? list[0].studentId;
  });

  protected readonly teachers = rxResource({
    params: () => this.child() ?? undefined,
    stream: ({ params: studentId }) =>
      this.#http.get<DirectTeacher[]>('/api/v1/communication/direct/teachers', { params: { studentId } }),
  });

  /** The school isn't offered when it can't be reached; the teachers still are. */
  protected readonly schools = rxResource({
    params: () => this.child() ?? undefined,
    stream: ({ params: studentId }) =>
      this.#http
        .get<DirectInboxSchool[]>('/api/v1/communication/direct/schools', { params: { studentId } })
        .pipe(catchError(() => of([] as DirectInboxSchool[]))),
  });

  /** Another child starts the choice over (their teachers and school differ). */
  protected readonly recipient = linkedSignal<string | null, Recipient | null>({
    source: this.child,
    computation: (child) => {
      // The preset teacher, while on the preset child and among that child's teachers.
      const userId = this.toTeacher();
      if (!userId || !child || child !== this.forChild()) return null;
      return (this.teachers.value() ?? []).some((t) => t.userId === userId) ? { kind: 'teacher', userId } : null;
    },
  });
  protected readonly categoryId = linkedSignal<Recipient | null, string>({ source: this.recipient, computation: () => '' });
  protected readonly subject = signal('');
  protected readonly body = linkedSignal(() => {
    const about = this.about()?.trim();
    return about ? `Sobre la tarea «${about}»: ` : '';
  });
  protected readonly sending = signal(false);
  protected readonly failed = signal<string | null>(null);

  protected readonly teacher = computed(() => {
    const to = this.recipient();
    return to?.kind === 'teacher' ? ((this.teachers.value() ?? []).find((t) => t.userId === to.userId) ?? null) : null;
  });

  protected readonly categories = computed(() => {
    const to = this.recipient();
    return to?.kind === 'school' ? ((this.schools.value() ?? []).find((s) => s.id === to.schoolId)?.categories ?? []) : [];
  });

  protected readonly canSend = computed(() => {
    const to = this.recipient();
    if (!to || !this.child() || !this.body().trim()) return false;
    if (to.kind === 'teacher') return true;
    const subject = this.subject().trim();
    return !!this.categoryId() && subject.length >= 3 && subject.length <= 120;
  });

  protected isTeacher(t: DirectTeacher): boolean {
    const to = this.recipient();
    return to?.kind === 'teacher' && to.userId === t.userId;
  }

  protected isSchool(s: DirectInboxSchool): boolean {
    const to = this.recipient();
    return to?.kind === 'school' && to.schoolId === s.id;
  }

  /** COM-004 FR .1: what the teacher is to the child, on one line. */
  protected teaches(t: DirectTeacher): string {
    return [t.homeroomOf ? `Consejero/a de ${t.homeroomOf}` : null, ...t.courses].filter(Boolean).join(' · ');
  }

  protected initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const to = this.recipient();
    const studentId = this.child();
    if (!to || !studentId || !this.canSend() || this.sending()) return;
    this.sending.set(true);
    this.failed.set(null);
    const body = this.body().trim();
    try {
      const conversation = await firstValueFrom(
        to.kind === 'teacher'
          ? this.#http.post<DirectConversationDetail>('/api/v1/communication/direct/teachers', {
              teacherUserId: to.userId,
              studentId,
              body,
            })
          : this.#http.post<DirectConversationDetail>('/api/v1/communication/direct/inbox', {
              studentId,
              categoryId: this.categoryId(),
              subject: this.subject().trim(),
              body,
            }),
      );
      this.#haptics.success();
      await this.#router.navigate(['/messages/direct', conversation.id], { replaceUrl: true });
    } catch (error) {
      this.failed.set(sendErrorText(error));
      this.#haptics.error();
    } finally {
      this.sending.set(false);
    }
  }

  #remembered(): string | null {
    const userId = this.#session.user()?.id;
    if (!userId) return null;
    try {
      return localStorage.getItem(`${HOME_KEY}.${userId}`);
    } catch {
      return null;
    }
  }
}
