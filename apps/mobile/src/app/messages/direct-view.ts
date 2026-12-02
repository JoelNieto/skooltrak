import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { MessageBubble } from '#/ui/message-bubble';
import { Skeleton } from '#/ui/skeleton';
import { DirectConversationDetail, PARENT_INBOX_STATUS_LABELS } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { tap } from 'rxjs';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { rowSchool } from './message-rows';

const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * A direct conversation, read (FR-MOB-003.6 reading part; opening it marks it read on the server,
 * FR .7). The guardian sees when the other side read their messages (*Leído*). Replying arrives with
 * MOB-003-S03. This is also where a direct-message push opens (MOB-002-S01).
 */
@Component({
  selector: 'mob-direct-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, Icon, MessageBubble, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="direct">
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
            <span uiBadge tone="info" size="sm">{{ status(c) }}</span>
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

  protected status(c: DirectConversationDetail): string {
    return c.inboxStatus ? PARENT_INBOX_STATUS_LABELS[c.inboxStatus] : '';
  }

  protected date(iso: string): string {
    return when.format(new Date(iso));
  }
}
