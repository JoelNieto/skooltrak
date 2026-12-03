import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { MessageBubble } from '#/ui/message-bubble';
import { Skeleton } from '#/ui/skeleton';
import { DirectConversationDetail, PARENT_INBOX_STATUS_LABELS } from '@/shared';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom, tap } from 'rxjs';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { Composer } from './composer';
import { rowSchool } from './message-rows';
import { sendErrorText } from './send-error';

const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * A direct conversation (FR-MOB-003.6; opening it marks it read on the server, FR .7). The guardian
 * sees when the other side read their messages (*Leído*) and replies from the box pinned above the
 * tabs (MOB-003-S03). A closed conversation stays readable without a box (COM-004 BR .11); a failed
 * send keeps the text and says why (BR-MOB-003.9). This is also where a direct-message push opens
 * (MOB-002-S01).
 */
@Component({
  selector: 'mob-direct-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, Composer, Icon, MessageBubble, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="direct" [class.with-composer]="conversation.value()?.open">
      <a routerLink="/messages" class="back"><ui-icon name="arrow-left" /> Mensajes</a>

      @if (conversation.error()) {
        <div uiAlert tone="danger">
          <ui-icon name="circle-alert" />
          <span>No se pudo abrir esta conversación.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="conversation.reload()">Reintentar</button>
        </div>
      } @else if (conversation.value(); as c) {
        <header class="head">
          <span class="school">{{ schoolName() }}</span>
          <h1 class="title">{{ c.counterpart.name }}</h1>
          @if (c.subject) {
            <span class="sub">{{ c.subject }}</span>
          }
          @if (c.student) {
            <span class="sub">Sobre {{ c.student.name }}</span>
          }
          @if (c.inboxStatus) {
            <span uiBadge tone="info" size="sm" data-testid="inbox-status">{{ status(c) }}</span>
          }
          @if (c.officeHours) {
            <span class="sub hours"><ui-icon name="clock" /> Horario de atención: {{ c.officeHours }}</span>
          }
        </header>

        <div class="thread" role="log" aria-label="Mensajes">
          @for (m of c.messages; track m.id) {
            <lib-message-bubble
              [body]="m.body"
              [senderName]="m.sender?.name ?? ''"
              [sentAt]="date(m.createdAt) + (m.mine && m.readByCounterpart ? ' · Leído' : '')"
              [mine]="m.mine"
            />
          } @empty {
            <p class="empty">Sin mensajes todavía.</p>
          }
        </div>

        @if (c.open) {
          <mob-composer
            pinned
            [(draft)]="draft"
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
      } @else {
        <div class="skeletons" aria-busy="true" aria-label="Cargando conversación">
          <div uiSkeleton class="block h-10 w-2/3"></div>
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
      padding: 1rem;
    }
    /* Room for the pinned box above the tabs. */
    .page.with-composer {
      padding-bottom: 5.5rem;
    }
    .hours {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
    }
    .closed {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
      padding: 0.75rem;
      border-radius: var(--radius-box);
      background: var(--ui-surface-2);
      font-size: 0.875rem;
      color: var(--ui-ink-muted);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-height: 2.75rem;
      color: var(--ui-action);
      text-decoration: none;
      font-size: 0.875rem;
    }
    .head {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.25rem;
    }
    .school,
    .sub {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.375rem;
    }
    .thread {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .empty {
      text-align: center;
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
  readonly #http = inject(HttpClient);
  readonly #unread = inject(Unread);
  readonly #schools = inject(MySchools);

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

  protected readonly schoolName = computed(() => {
    const c = this.conversation.value();
    return c
      ? rowSchool(this.#schools.schools(), {
          organizationId: c.organizationId,
          schoolId: c.school?.id,
          studentId: c.student?.id,
        }).name
      : '';
  });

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
    } catch (error) {
      this.failed.set(sendErrorText(error));
      if (error instanceof HttpErrorResponse && error.status === 403) this.conversation.reload();
    } finally {
      this.sending.set(false);
    }
  }

  protected status(c: DirectConversationDetail): string {
    return c.inboxStatus ? PARENT_INBOX_STATUS_LABELS[c.inboxStatus] : '';
  }

  protected date(iso: string): string {
    return when.format(new Date(iso));
  }
}
