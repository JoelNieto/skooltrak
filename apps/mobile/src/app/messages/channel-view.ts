import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { ChannelDetail, ChannelPost, ChannelReply, ChannelReplyThread } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { catchError, firstValueFrom, map, of, switchMap, tap } from 'rxjs';
import { MySchools } from '../core/my-schools';
import { Session } from '../core/session';
import { Unread } from '../core/unread';
import { Composer } from './composer';
import { rowSchool } from './message-rows';
import { sendErrorText } from './send-error';

const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * FR-MOB-003.5 and .7: a channel's posts. Opening it marks its posts read on the server; a post that
 * asks for it can be confirmed. Confirmations are saved only on the server, and a failed one says so
 * and can be retried (BR-MOB-003.5). Where the channel lets parents reply (`canReply`), *Responder*
 * opens the post's replies with a box (MOB-003-S03, COM-003 FR .10): in a private channel the
 * guardian sees only their own thread with the channel's managers.
 */
@Component({
  selector: 'mob-channel-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, Composer, EmptyState, Icon, RouterLink, Skeleton],
  template: `
    <div class="page" data-testid="channel">
      <a routerLink="/messages" class="back"><ui-icon name="arrow-left" /> Mensajes</a>

      @if (channel.error()) {
        <div uiAlert tone="danger">
          <ui-icon name="circle-alert" />
          <span>No se pudo abrir este canal.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="channel.reload()">Reintentar</button>
        </div>
      } @else if (channel.value(); as c) {
        <header class="head">
          <span class="school">{{ schoolName() }}</span>
          <h1 class="title">{{ c.name }}</h1>
          <span class="target">{{ c.targetName }}</span>
          @if (c.archived) {
            <span uiBadge tone="neutral" size="sm">Archivado</span>
          }
        </header>

        @if (c.posts.length) {
          <ol class="posts" role="list" aria-label="Publicaciones">
            @for (p of c.posts; track p.id) {
              <li class="post" [attr.data-post]="p.id">
                <div class="meta">
                  <strong>{{ p.author?.name ?? 'Escuela' }}</strong>
                  <span>{{ date(p.createdAt) }}</span>
                  @if (p.pinned) {
                    <span uiBadge tone="info" size="sm">Fijado</span>
                  }
                </div>
                <p class="body">{{ p.body }}</p>
                @if (p.requiresConfirmation) {
                  @if (confirmedAt(p); as at) {
                    <p class="confirmed" data-testid="confirmed">
                      <ui-icon name="circle-check" /> Lectura confirmada · {{ date(at) }}
                    </p>
                  } @else {
                    <button
                      uiButton
                      variant="primary"
                      size="sm"
                      type="button"
                      [loading]="confirming() === p.id"
                      [disabled]="confirming() !== null || connectivity.offline()"
                      (click)="confirm(c, p)"
                    >
                      Confirmar lectura
                    </button>
                    @if (connectivity.offline()) {
                      <p class="offline-note" data-testid="offline-note">{{ offlineAction }}</p>
                    }
                    @if (failed() === p.id) {
                      <div uiAlert tone="danger" class="mt">
                        <span>No se pudo confirmar. Intenta de nuevo.</span>
                      </div>
                    }
                  }
                }
                @if (replyable(c) || replyCount(p) > 0) {
                  <button
                    type="button"
                    class="replies-toggle"
                    [attr.aria-expanded]="openPost() === p.id"
                    [attr.aria-controls]="'replies-' + p.id"
                    (click)="toggleReplies(p)"
                  >
                    <ui-icon name="message-circle" />
                    {{ replyLabel(c, p) }}
                  </button>
                }
                @if (openPost() === p.id) {
                  <section class="thread" [id]="'replies-' + p.id" [attr.aria-label]="'Respuestas a ' + (p.author?.name ?? 'la publicación')">
                    @if (replies.error()) {
                      <div uiAlert tone="danger">
                        <span>No se pudieron cargar las respuestas.</span>
                        <button uiButton variant="ghost" size="sm" type="button" (click)="replies.reload()">Reintentar</button>
                      </div>
                    } @else if (replies.value(); as list) {
                      @if (list.length) {
                        <ol class="reply-list" role="list">
                          @for (r of list; track r.id) {
                            <li class="reply" [class.mine]="isMine(r)" [attr.data-reply]="r.id">
                              <span class="reply-meta">
                                <strong>{{ isMine(r) ? 'Tú' : (r.author?.name ?? 'Escuela') }}</strong>
                                @if (r.fromManager) {
                                  <span uiBadge tone="info" size="sm">Docente</span>
                                }
                                <span>{{ date(r.createdAt) }}</span>
                              </span>
                              <span class="reply-body">{{ r.body }}</span>
                            </li>
                          }
                        </ol>
                      }
                      @if (replyable(c)) {
                        <p class="privacy">
                          {{ c.replyVisibility === 'PRIVATE' ? 'Solo tú y quienes administran el canal ven tus respuestas.' : 'Todos en el canal ven las respuestas.' }}
                        </p>
                        <mob-composer
                          [(draft)]="replyDraft"
                          [sending]="replySending()"
                          [failed]="replyFailed()"
                          label="Respuesta"
                          placeholder="Escribe tu respuesta…"
                          (send)="reply(c, p, $event)"
                        />
                      }
                    } @else {
                      <div uiSkeleton class="block h-12 w-full" aria-busy="true" aria-label="Cargando respuestas"></div>
                    }
                  </section>
                }
              </li>
            }
          </ol>
        } @else {
          <lib-empty-state title="Sin publicaciones" description="Las publicaciones de este canal aparecerán aquí." icon="megaphone" />
        }
      } @else {
        <div class="skeletons" aria-busy="true" aria-label="Cargando canal">
          <div uiSkeleton class="block h-10 w-2/3"></div>
          <div uiSkeleton class="block h-24 w-full"></div>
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
    .target {
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.375rem;
    }
    .posts {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .post {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      padding: 0.875rem;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .meta strong {
      color: var(--ui-ink-strong);
    }
    .body {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .offline-note {
      margin: 0.375rem 0 0;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .confirmed {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      margin: 0;
      font-size: 0.875rem;
      color: var(--color-success);
    }
    .replies-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      min-height: 2.75rem;
      padding: 0;
      border: 0;
      background: none;
      color: var(--ui-action);
      font: inherit;
      font-size: 0.875rem;
      font-weight: 600;
    }
    .thread {
      align-self: stretch;
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      padding-top: 0.625rem;
      border-top: 1px solid var(--ui-line);
    }
    .reply-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .reply {
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      max-width: 90%;
      padding: 0.5rem 0.75rem;
      border-radius: 0.875rem;
      background: var(--ui-surface-2);
    }
    .reply.mine {
      align-self: flex-end;
      background: var(--ui-action-subtle);
    }
    .reply-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .reply-meta strong {
      color: var(--ui-ink-strong);
    }
    .reply-body {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .privacy {
      margin: 0;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .mt {
      margin-top: 0.25rem;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class ChannelView {
  readonly #http = inject(HttpClient);
  readonly #unread = inject(Unread);
  readonly #schools = inject(MySchools);
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  /** Route parameter. */
  readonly id = input.required<string>();

  /** FR .7: opening the channel marks it read, then the tab's count refreshes. */
  protected readonly channel = rxResource({
    params: () => this.id(),
    stream: ({ params: id }) =>
      this.#http.get<ChannelDetail>(`/api/v1/communication/channels/${id}`).pipe(
        switchMap((detail) =>
          // A failed read mark doesn't hide the posts; the next opening marks them again.
          this.#http.post(`/api/v1/communication/channels/${id}/read`, {}).pipe(
            catchError(() => of(null)),
            tap(() => void this.#unread.refresh()),
            map(() => detail),
          ),
        ),
      ),
  });

  protected readonly schoolName = computed(() => {
    const c = this.channel.value();
    return c ? rowSchool(this.#schools.schools(), { organizationId: c.organizationId, schoolId: c.schoolId }).name : '';
  });

  protected readonly confirming = signal<string | null>(null);
  protected readonly failed = signal<string | null>(null);
  readonly #confirmed = signal<Record<string, string>>({});

  protected confirmedAt(p: ChannelPost): string | null {
    return this.#confirmed()[p.id] ?? p.confirmedAt;
  }

  protected async confirm(c: ChannelDetail, p: ChannelPost): Promise<void> {
    this.confirming.set(p.id);
    this.failed.set(null);
    try {
      await firstValueFrom(this.#http.post(`/api/v1/communication/channels/${c.id}/posts/${p.id}/confirm`, {}));
      this.#confirmed.update((m) => ({ ...m, [p.id]: new Date().toISOString() }));
    } catch {
      this.failed.set(p.id);
    } finally {
      this.confirming.set(null);
    }
  }

  // ── Replies (MOB-003-S03) ──
  readonly #session = inject(Session);
  /** The post whose replies are open; one at a time. */
  protected readonly openPost = signal<string | null>(null);
  protected readonly replyDraft = signal('');
  protected readonly replySending = signal(false);
  protected readonly replyFailed = signal<string | null>(null);
  /** How far each post's count moved since the channel loaded, so it follows without a reload. */
  readonly #added = signal<Record<string, number>>({});
  private readonly composer = viewChild(Composer);

  protected readonly replies = rxResource({
    params: () => {
      const postId = this.openPost();
      return postId ? { channelId: this.id(), postId } : undefined;
    },
    stream: ({ params }) =>
      this.#http
        .get<ChannelReplyThread[]>(`/api/v1/communication/channels/${params.channelId}/posts/${params.postId}/replies`)
        .pipe(map((threads) => threads.flatMap((t) => t.replies))),
  });

  /** COM-003 FR .10: members reply where the channel allows it, never in an archived or closed one. */
  protected replyable(c: ChannelDetail): boolean {
    return c.canReply && !c.archived;
  }

  protected replyCount(p: ChannelPost): number {
    return p.replyCount + (this.#added()[p.id] ?? 0);
  }

  protected replyLabel(c: ChannelDetail, p: ChannelPost): string {
    const n = this.replyCount(p);
    const count = n === 1 ? '1 respuesta' : `${n} respuestas`;
    if (!this.replyable(c)) return `Ver ${count}`;
    return n ? `${count} · Responder` : 'Responder';
  }

  protected toggleReplies(p: ChannelPost): void {
    this.openPost.update((open) => (open === p.id ? null : p.id));
    this.replyDraft.set('');
    this.replyFailed.set(null);
  }

  protected isMine(r: ChannelReply): boolean {
    const me = this.#session.user()?.id;
    return !!me && r.author?.id === me;
  }

  /** Sent only on *Enviar*; a failure keeps the text and says why (BR-MOB-003.9). */
  protected async reply(c: ChannelDetail, p: ChannelPost, body: string): Promise<void> {
    this.replySending.set(true);
    this.replyFailed.set(null);
    try {
      const thread = await firstValueFrom(
        this.#http.post<ChannelReplyThread>(`/api/v1/communication/channels/${c.id}/posts/${p.id}/replies`, { body }),
      );
      // A private channel answers with the guardian's own thread, a public one with every reply: either
      // way, what the guardian can see, which is what the post's count counts.
      this.replies.set(thread.replies);
      this.#added.update((m) => ({ ...m, [p.id]: thread.replies.length - p.replyCount }));
      this.replyDraft.set('');
      this.composer()?.reset();
    } catch (error) {
      this.replyFailed.set(sendErrorText(error));
    } finally {
      this.replySending.set(false);
    }
  }

  protected date(iso: string): string {
    return when.format(new Date(iso));
  }
}
