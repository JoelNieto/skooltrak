import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { EmptyState } from '#/ui/empty-state';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { ChannelDetail, ChannelPost } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, firstValueFrom, map, of, switchMap, tap } from 'rxjs';
import { MySchools } from '../core/my-schools';
import { Unread } from '../core/unread';
import { rowSchool } from './message-rows';

const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * FR-MOB-003.5 (reading and confirming) and .7: a channel's posts. Opening it marks its posts read on
 * the server; a post that asks for it can be confirmed. Confirmations are saved only on the server,
 * and a failed one says so and can be retried (BR-MOB-003.5). Replies arrive with MOB-003-S03.
 */
@Component({
  selector: 'mob-channel-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Alert, Badge, Button, EmptyState, Icon, RouterLink, Skeleton],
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
                      [disabled]="confirming() !== null"
                      (click)="confirm(c, p)"
                    >
                      Confirmar lectura
                    </button>
                    @if (failed() === p.id) {
                      <div uiAlert tone="danger" class="mt">
                        <span>No se pudo confirmar. Intenta de nuevo.</span>
                      </div>
                    }
                  }
                }
                @if (p.replyCount > 0) {
                  <p class="replies">{{ p.replyCount === 1 ? '1 respuesta' : p.replyCount + ' respuestas' }}</p>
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
    .confirmed {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      margin: 0;
      font-size: 0.875rem;
      color: var(--color-success);
    }
    .replies {
      margin: 0;
      font-size: 0.8125rem;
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

  protected date(iso: string): string {
    return when.format(new Date(iso));
  }
}
