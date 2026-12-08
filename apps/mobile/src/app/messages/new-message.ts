import { Alert } from '#/ui/alert';
import { Button } from '#/ui/button';
import { Chip } from '#/ui/chip';
import { UiField, UiInput } from '#/ui/field';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import {
  DirectConversationDetail,
  DirectConversationSummary,
  DirectInboxSchool,
  DirectTeacher,
  ParentChildrenResponse,
} from '@/shared';
import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, firstValueFrom, forkJoin, map, of } from 'rxjs';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { Haptics } from '../core/haptics';
import { MentionField } from './mention-field';
import { personFace, RowAvatar as Avatar } from './message-rows';
import { RowAvatar } from './row-avatar';
import { sendErrorText } from './send-error';
import { ThreadBar } from './thread-bar';

/** What the address names, once loaded. */
interface Context {
  /** The child's name, for the bar. */
  child: string | null;
  teacher: DirectTeacher | null;
  school: DirectInboxSchool | null;
  /** A conversation with this teacher about this child already exists: open it instead (COM-004 BR .1-.3). */
  existing: string | null;
}

/**
 * MOB-005-S03, FR-MOB-005.15: the composer *Escribir* opens, full screen, once the guardian chose the
 * child and the recipient in the sheet (`NewMessageSheet`; FR-MOB-003.14, COM-004). The address says
 * who and about whom: `?forChild=<student>&toTeacher=<user>` or `?forChild=<student>&toSchool=<school>`,
 * and optionally `&about=<assignment title>`, which starts the text with it (MOB-003-S08's *Escribir*
 * on an assignment still lands here). The recipient is in the bar; back returns to Mensajes.
 *
 * - A teacher the guardian already has a conversation with about that child: that conversation opens
 *   instead, ready to write (COM-004 FR .2, BR .1-.3), unless an assignment note was asked for.
 * - A new teacher conversation: an empty box; the conversation is created on the first send.
 * - The school's inbox: the box also asks for a category and a subject (COM-004 FR .7, .16).
 * - A failure keeps everything typed and says why in the server's words (BR-MOB-003.9, BR-MOB-005.1).
 * - Without a recipient in the address it goes back to Mensajes and opens the sheet.
 */
@Component({
  selector: 'mob-new-message',
  imports: [Alert, Button, Chip, Icon, MentionField, RouterLink, RowAvatar, Skeleton, ThreadBar, UiField, UiInput],
  template: `
    <div class="page" data-testid="new-message">
      <mob-thread-bar [heading]="heading()" [sub]="sub()">
        <mob-row-avatar lead [avatar]="avatar()" [imageUrl]="photo()" />
      </mob-thread-bar>

      @if (context.error()) {
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudo abrir el mensaje.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="context.reload()">Reintentar</button>
        </div>
      } @else if (context.value(); as ctx) {
        @if (ctx.existing) {
          <div class="mx skeletons" aria-busy="true" aria-label="Abriendo la conversación">
            <div uiSkeleton class="block h-12 w-2/3"></div>
          </div>
        } @else if (!to()) {
          <!-- The teacher no longer accepts parent messages, or the school lost its handler (BR-MOB-005.1). -->
          <div uiAlert tone="warning" class="mx" data-testid="recipient-gone">
            <ui-icon name="info" />
            <span>
              {{ toSchool() ? 'La escuela no recibe mensajes por ahora.' : 'Este docente no recibe mensajes nuevos de acudientes.' }}
              <a routerLink="/messages" class="underline">Volver a Mensajes</a>
            </span>
          </div>
        } @else {
          <form class="step mx" aria-label="Tu mensaje" (submit)="submit($event)">
            @if (to(); as to) {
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
                  [mobMention]="{ studentId: forChild() }"
                  [value]="body()"
                  (input)="body.set($any($event.target).value)"
                ></textarea>
              </ui-field>
              @if (to.kind === 'teacher') {
                <!-- COM-004 FR .6: what to expect; informational only. -->
                <p class="hint">
                  {{ to.teacher.officeHours ? 'Horario de atención: ' + to.teacher.officeHours : 'Los docentes responden en horario escolar.' }}
                </p>
              }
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
    .categories {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }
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
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  /**
   * From the address (`?forChild=&toTeacher=|toSchool=&about=`): the child, the teacher (their user id)
   * or the school, and what the message is about (an assignment's title, MOB-003-S08).
   */
  readonly forChild = input<string | undefined>();
  readonly toTeacher = input<string | undefined>();
  readonly toSchool = input<string | undefined>();
  readonly about = input<string | undefined>();

  protected readonly context = rxResource({
    params: () => {
      const child = this.forChild();
      const teacher = this.toTeacher();
      const school = this.toSchool();
      if (!child || (!teacher && !school)) return undefined;
      return { child, teacher, school, about: !!this.about()?.trim() };
    },
    stream: ({ params }) => {
      const studentId = params.child;
      return forkJoin({
        children: this.#http.get<ParentChildrenResponse>('/api/v1/home/parent/children'),
        teachers: params.teacher
          ? this.#http.get<DirectTeacher[]>('/api/v1/communication/direct/teachers', { params: { studentId } })
          : of(null),
        schools: params.school
          ? this.#http
              .get<DirectInboxSchool[]>('/api/v1/communication/direct/schools', { params: { studentId } })
              .pipe(catchError(() => of([] as DirectInboxSchool[])))
          : of(null),
        // COM-004 FR .2: a conversation with this teacher about this child is reopened, not duplicated.
        conversations:
          params.teacher && !params.about
            ? this.#http
                .get<DirectConversationSummary[]>('/api/v1/communication/direct')
                .pipe(catchError(() => of([] as DirectConversationSummary[])))
            : of([] as DirectConversationSummary[]),
      }).pipe(
        map(
          ({ children, teachers, schools, conversations }): Context => ({
            child: children.children.find((c) => c.studentId === studentId)?.name ?? null,
            teacher: teachers?.find((t) => t.userId === params.teacher) ?? null,
            school: schools?.find((s) => s.id === params.school) ?? null,
            existing:
              conversations.find((c) => c.kind === 'TEACHER' && c.counterpart.id === params.teacher && c.student?.id === studentId)?.id ??
              null,
          }),
        ),
      );
    },
  });

  protected readonly to = computed(() => {
    const ctx = this.context.value();
    if (ctx?.teacher) return { kind: 'teacher' as const, teacher: ctx.teacher };
    if (ctx?.school) return { kind: 'school' as const, school: ctx.school };
    return null;
  });

  protected readonly heading = computed(() => {
    const to = this.to();
    if (to?.kind === 'teacher') return to.teacher.name;
    if (to?.kind === 'school') return `Personal de la escuela · ${to.school.name}`;
    return 'Nuevo mensaje';
  });
  protected readonly sub = computed(() => {
    const child = this.context.value()?.child;
    return child ? `Sobre ${child}` : null;
  });
  protected readonly avatar = computed<Avatar>(() => {
    const to = this.to();
    return to?.kind === 'teacher'
      ? personFace({ id: to.teacher.userId, name: to.teacher.name, color: to.teacher.color }).avatar
      : { icon: 'school' };
  });
  /** COM-006 FR .1: the teacher's photo, from the same list; initials without it. */
  protected readonly photo = computed(() => {
    const to = this.to();
    return to?.kind === 'teacher' ? (to.teacher.imageUrl ?? null) : null;
  });

  protected readonly categoryId = signal('');
  protected readonly subject = signal('');
  protected readonly body = linkedSignal(() => {
    const about = this.about()?.trim();
    return about ? `Sobre la tarea «${about}»: ` : '';
  });
  protected readonly sending = signal(false);
  protected readonly failed = signal<string | null>(null);

  protected readonly categories = computed(() => {
    const to = this.to();
    return to?.kind === 'school' ? to.school.categories : [];
  });

  protected readonly canSend = computed(() => {
    const to = this.to();
    if (!to || !this.body().trim()) return false;
    if (to.kind === 'teacher') return true;
    const subject = this.subject().trim();
    return !!this.categoryId() && subject.length >= 3 && subject.length <= 120;
  });

  constructor() {
    // Without a recipient there is nothing to write: back to Mensajes, with the sheet open (a bare /messages/new).
    effect(() => {
      if (!this.forChild() || (!this.toTeacher() && !this.toSchool())) {
        void this.#router.navigate(['/messages'], { queryParams: { escribir: 1 }, replaceUrl: true });
      }
    });
    // An existing conversation with the teacher about the child opens, ready to write.
    effect(() => {
      const id = this.context.value()?.existing;
      if (id) void this.#router.navigate(['/messages/direct', id], { replaceUrl: true });
    });
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const to = this.to();
    const studentId = this.forChild();
    if (!to || !studentId || !this.canSend() || this.sending()) return;
    this.sending.set(true);
    this.failed.set(null);
    const body = this.body().trim();
    try {
      const conversation = await firstValueFrom(
        to.kind === 'teacher'
          ? this.#http.post<DirectConversationDetail>('/api/v1/communication/direct/teachers', {
              teacherUserId: to.teacher.userId,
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
}
