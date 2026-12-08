import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { DirectConversationDetail, extractKeys, PARENT_INBOX_STATUS_LABELS } from '@/shared';
import { MessageText } from '@/ui';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, Injector, input, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, tap } from 'rxjs';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { Composer } from './composer';
import { DirectDetailsSheet } from './direct-details-sheet';
import { mentionLink } from './mention-link';
import { byDay, clockTime, counterpartFace, Face, personFace, RowSchool, rowSchool, threadRuns } from './message-rows';
import { RowAvatar } from './row-avatar';
import { sendErrorText } from './send-error';
import { ThreadBar } from './thread-bar';
import { refreshable } from '../core/screen-refresh';
import { Haptics } from '../core/haptics';
import { Connectivity } from '../core/connectivity';

/**
 * A direct conversation (FR-MOB-003.6; opening it marks it read on the server, FR .7). The guardian
 * sees when the other side read their messages (*Leído*) and replies from the box pinned above the
 * tabs (MOB-003-S03). Messages are grouped by day, each with its time; the bar on top keeps who it is
 * with and what it is about (subject, child, school) in view. A closed conversation stays readable without a box (COM-004 BR .11); a failed
 * send keeps the text and says why (BR-MOB-003.9). This is also where a direct-message push opens
 * (MOB-002-S01).
 */
@Component({
  selector: 'mob-direct-view',
  imports: [Alert, Badge, Button, Composer, DirectDetailsSheet, Icon, MessageText, RowAvatar, Skeleton, ThreadBar],
  template: `
    <div class="page" data-testid="direct" [class.with-composer]="open()">
      @if (conversation.error()) {
        <mob-thread-bar heading="Conversación" />
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudo abrir esta conversación.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="conversation.reload()">Reintentar</button>
        </div>
      } @else if (conversation.value(); as c) {
        <mob-thread-bar
          [heading]="c.counterpart.name"
          [sub]="about()"
          [detailsOpen]="detailsOpen()"
          detailsControls="direct-details"
          (details)="detailsOpen.set(true)"
        >
          <mob-row-avatar lead [avatar]="face().avatar" [imageUrl]="face().imageUrl" />
          @if (c.inboxStatus) {
            <span uiBadge tone="info" size="sm" class="bar-badge" data-testid="inbox-status">{{ status(c) }}</span>
          }
        </mob-thread-bar>

        <div class="thread" role="log" aria-label="Mensajes">
          @if (c.officeHours) {
            <p class="note"><ui-icon name="clock" /> Horario de atención: {{ c.officeHours }}</p>
          }
          @for (day of days(); track day.key) {
            <p class="day">{{ day.label }}</p>
            @for (r of day.items; track r.message.id) {
              @let m = r.message;
              <div class="msg" [class.mine]="m.mine" data-message>
                @if (!m.mine) {
                  <!-- COM-006 FR .1: the first message of a run carries the avatar; the rest keep its place. -->
                  <span class="lead">
                    @if (r.firstOfRun) {
                      @let who = faceOf(c, m);
                      <mob-row-avatar class="thread-face" data-testid="thread-avatar" [avatar]="who.avatar" [imageUrl]="who.imageUrl" />
                    }
                  </span>
                }
                <span class="col">
                  @if (r.firstOfRun) {
                    <span class="sender" data-testid="thread-sender">{{ senderName(c, m) }}</span>
                  }
                  <lib-message-text class="bubble" [body]="m.body" [mentions]="m.mentions" [link]="mentionLink" chipClass="tap" />
                  <span class="stamp">
                    {{ time(m.createdAt) }}
                    @if (m.mine && m.readByCounterpart) {
                      · <span class="read"><ui-icon name="check-check" /> Leído</span>
                    }
                  </span>
                </span>
              </div>
            }
          } @empty {
            <p class="empty">Sin mensajes todavía.</p>
          }
        </div>

        @if (c.open) {
          <mob-composer
            pinned
            [(draft)]="draft"
            [mentions]="{ studentId: c.student?.id }"
            [sending]="sending()"
            [failed]="failed()"
            [placeholder]="c.kind === 'SCHOOL_INBOX' ? 'Escribe a la escuela…' : 'Escribe un mensaje…'"
            (send)="send(c, $event)"
          />
        } @else {
          <p class="closed" data-testid="conversation-closed">
            <ui-icon name="info" /> Esta conversación está cerrada. Puedes leerla, pero ya no recibe mensajes.
          </p>
        }

        <!-- COM-006 FR .14: Detalles in a sheet over the conversation; no route change (BR .4). -->
        <mob-direct-details-sheet
          id="direct-details"
          [conversation]="c"
          [school]="school()"
          [offline]="connectivity.offline()"
          [(open)]="detailsOpen"
          (reported)="onReported(c.id)"
        />
      } @else {
        <mob-thread-bar heading="Conversación" />
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando conversación">
          <div uiSkeleton class="block h-12 w-2/3"></div>
          <div uiSkeleton class="block h-12 w-2/3 self-end"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
    }
    /* Room for the pinned box above the tabs. */
    .page.with-composer {
      padding-bottom: 4.75rem;
    }
    .bar-badge {
      flex: none;
    }
    .mx {
      margin: 1rem;
    }
    .thread {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      padding: 0.75rem 0.75rem 1rem;
    }
    .note {
      align-self: center;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      margin: 0 0 0.25rem;
      padding: 0.25rem 0.75rem;
      border-radius: 9999px;
      background: var(--ui-surface-2);
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .day {
      align-self: center;
      margin: 0.5rem 0 0.125rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .msg {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      max-width: 90%;
    }
    .msg.mine {
      align-self: flex-end;
    }
    /* The avatar's place (32 px, COM-006 §7), kept by every message of a run so the bubbles line up. */
    .lead {
      flex: none;
      width: 2rem;
    }
    .thread-face {
      --avatar-size: 2rem;
    }
    .col {
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.125rem;
    }
    .mine .col {
      align-items: flex-end;
    }
    .sender {
      padding: 0 0.5rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ui-ink-muted);
    }
    .bubble {
      margin: 0;
      padding: 0.5rem 0.75rem;
      border: 1px solid var(--ui-line);
      border-radius: 1.125rem 1.125rem 1.125rem 0.375rem;
      background: var(--ui-surface-1);
      font-size: 0.9375rem;
      line-height: 1.375rem;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .mine .bubble {
      border-color: transparent;
      border-radius: 1.125rem 1.125rem 0.375rem 1.125rem;
      background: var(--ui-action);
      color: var(--ui-action-content);
    }
    .stamp {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0 0.375rem;
      font-size: 0.6875rem;
      color: var(--ui-ink-muted);
    }
    .read {
      display: inline-flex;
      align-items: center;
      gap: 0.125rem;
      color: var(--color-success);
      font-weight: 600;
    }
    .empty {
      text-align: center;
      color: var(--ui-ink-muted);
    }
    .closed {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0 0.75rem 1rem;
      padding: 0.75rem;
      border-radius: var(--radius-box);
      background: var(--ui-surface-2);
      font-size: 0.875rem;
      color: var(--ui-ink-muted);
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class DirectView {
  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.conversation);
  }

  readonly #injector = inject(Injector);
  readonly #http = inject(HttpClient);
  readonly #haptics = inject(Haptics);
  readonly #unread = inject(Unread);
  readonly #schools = inject(MySchools);
  protected readonly connectivity = inject(Connectivity);

  protected readonly mentionLink = mentionLink;

  /** Route parameter. */
  readonly id = input.required<string>();

  /** `GET direct/:id` marks the conversation read for the caller (COM-003 FR .13). */
  protected readonly conversation = rxResource({
    params: () => this.id(),
    stream: ({ params: id }) =>
      this.#http
        .get<DirectConversationDetail>(`/api/v1/communication/direct/${id}`)
        .pipe(tap(() => void this.#unread.refresh())),
  });

  /** The conversation's school: its own, the child's, or the organization's only one (BR-MOB-003.6). */
  protected readonly school = computed<RowSchool | null>(() => {
    const c = this.conversation.error() ? undefined : this.conversation.value();
    if (!c) return null;
    return rowSchool(this.#schools.schools(), { organizationId: c.organizationId, schoolId: c.school?.id, studentId: c.student?.id });
  });

  /**
   * BR-MOB-003.6, COM-006 FR .14: under the name, "Sobre {hijo} · {rol}" (the counterpart's label: *Consejero/a de
   * 7.° A, Matemáticas*). Without a label, the subject, "Sobre {hijo} · {grupo}" and the school, as before.
   */
  protected readonly about = computed(() => {
    const c = this.conversation.error() ? undefined : this.conversation.value();
    if (!c) return '';
    const label = c.counterpartLabel?.trim();
    if (label && c.kind !== 'SCHOOL_INBOX') return c.student ? `Sobre ${c.student.name} · ${label}` : label;
    // COM-006 FR .2: "Sobre Sofía Herrera · 6.° A" when the child's group is known.
    const child = c.student ? (c.student.group ? `Sobre ${c.student.name} · ${c.student.group}` : `Sobre ${c.student.name}`) : null;
    return [c.subject, child, this.school()?.name].filter(Boolean).join(' · ');
  });

  /** COM-006 FR .14: whether the *Detalles* sheet is open. */
  protected readonly detailsOpen = signal(false);

  /** The report was saved: the conversation shows as reported without another request (as the web's page does). */
  protected onReported(id: string): void {
    this.conversation.update((current) => (current && current.id === id ? { ...current, reported: true } : current));
  }

  /** COM-006 FR .1, .3: the counterpart's photo and colour; for a parent's inbox conversation, the school's crest. */
  protected readonly face = computed<Face>(() => {
    const c = this.conversation.error() ? undefined : this.conversation.value();
    return c ? counterpartFace(c) : { avatar: { initials: '' }, imageUrl: null };
  });

  /** Who wrote a message of the other side: the person, or the school's crest for the inbox (BR .2). */
  protected faceOf(c: DirectConversationDetail, m: DirectConversationDetail['messages'][number]): Face {
    return c.kind !== 'SCHOOL_INBOX' && m.sender ? personFace(m.sender) : counterpartFace(c);
  }

  protected senderName(c: DirectConversationDetail, m: DirectConversationDetail['messages'][number]): string {
    return c.kind !== 'SCHOOL_INBOX' && m.sender ? m.sender.name : c.counterpart.name;
  }

  protected readonly open = computed(() => !this.conversation.error() && !!this.conversation.value()?.open);

  /** Days of messages; each day starts its runs again (COM-006 FR .1). */
  protected readonly days = computed(() =>
    byDay((this.conversation.error() ? undefined : this.conversation.value())?.messages ?? [], new Date()).map((d) => ({
      ...d,
      items: threadRuns(d.items),
    })),
  );

  protected readonly draft = signal('');
  protected readonly sending = signal(false);
  protected readonly failed = signal<string | null>(null);
  private readonly composer = viewChild(Composer);

  /**
   * FR-MOB-003.6: send, then show it as the last message. Only the server's answer clears the box;
   * a failure keeps the text and says why (BR-MOB-003.9). A closed conversation reloads, so the box
   * gives way to the notice.
   */
  protected async send(c: DirectConversationDetail, body: string): Promise<void> {
    this.sending.set(true);
    this.failed.set(null);
    const wasAtBottom = nearBottom();
    try {
      const sent = await firstValueFrom(
        this.#http.post<{ id: string; createdAt: string }>(`/api/v1/communication/direct/${c.id}/messages`, { body }),
      );
      this.conversation.update((current) =>
        current && current.id === c.id
          ? {
              ...current,
              messages: [
                ...current.messages,
                { id: sent.id, body, mine: true, sender: null, createdAt: sent.createdAt, readByCounterpart: false },
              ],
            }
          : current,
      );
      this.draft.set('');
      this.composer()?.reset();
      this.#haptics.success();
      // ACA-003-S04: the answer to a send has no mentions; a message with a key shows as plain text until
      // the conversation is read again, which brings the chip. Others have nothing to wait for.
      if (extractKeys(body).length) this.conversation.reload();
      // FR-MOB-001.20: follow the sent message, only when Paula was already reading the end.
      if (wasAtBottom) afterNextRender(() => scrollToEnd(), { injector: this.#injector });
    } catch (error) {
      this.failed.set(sendErrorText(error));
      this.#haptics.error();
      if (error instanceof HttpErrorResponse && error.status === 403) this.conversation.reload();
    } finally {
      this.sending.set(false);
    }
  }

  protected status(c: DirectConversationDetail): string {
    return c.inboxStatus ? PARENT_INBOX_STATUS_LABELS[c.inboxStatus] : '';
  }

  protected time(iso: string): string {
    return clockTime(iso);
  }
}

/** How close to the end (px) still counts as reading the end of a conversation. */
const NEAR_BOTTOM_PX = 80;

/** Whether the page is scrolled to (or near) its end. */
export function nearBottom(win: Window = window, doc: Document = document): boolean {
  return win.innerHeight + win.scrollY >= doc.documentElement.scrollHeight - NEAR_BOTTOM_PX;
}

/** Scrolls to the end of the page, smoothly unless the phone asks to reduce motion. */
export function scrollToEnd(win: Window = window, doc: Document = document): void {
  const reduce = typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  win.scrollTo({ top: doc.documentElement.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
}
