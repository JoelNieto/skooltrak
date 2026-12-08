import { Badge, Button, Card, CardBody, ChannelTile, EmptyState, Icon, Skeleton, Spinner } from '#/ui';
import { RecentChannelPost, whenText } from '@/shared';
import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from './channel-form';
import { CommunicationApi } from './communication-api';

const DAY_MS = 24 * 60 * 60 * 1000;
/** COM-005 FR .19: a post waiting for confirmation is highlighted for 30 days. */
const WAITING_WINDOW_MS = 30 * DAY_MS;

/**
 * The latest posts of the caller's channels on a home page.
 *
 * `member` (student and parent homes, COM-005 FR .19): *Avisos de la escuela*. The newest post of the
 * last 30 days that asks for a confirmation the caller hasn't given comes first, highlighted, with
 * *Confirmar lectura* (in place) and *Abrir el aviso*; the rest follow, unread ones with a dot. On the
 * parent home `studentId` is the child chosen in the switcher (BR-COM-005.9): `null` while it isn't
 * known yet (nothing loads), a value reloads the card. Without the input the card shows the caller's own channels.
 *
 * `admin`: the previous card of the admin home, until COM-005-S08 redesigns it.
 */
@Component({
  selector: 'app-recent-channel-posts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Badge, Button, Card, CardBody, ChannelTile, DatePipe, EmptyState, Icon, RouterLink, Skeleton, Spinner],
  template: `
    @if (variant() === 'admin') {
      <section uiCard aria-labelledby="recent-posts-title">
        <div uiCardBody>
          <div class="flex items-center justify-between gap-3">
            <h2 id="recent-posts-title" class="text-lg font-semibold text-ink-strong flex items-center gap-2">
              @if (showIcon()) {
                <ui-icon name="megaphone" class="text-primary" />
              }
              {{ heading() }}
            </h2>
            <a routerLink="/communication/channels" class="link link-primary text-sm">Ver todos</a>
          </div>
          @if (posts.isLoading() && !posts.hasValue()) {
            <div class="flex justify-center py-8"><span uiSpinner></span></div>
          } @else if (!(posts.value() ?? []).length) {
            <lib-empty-state title="Sin avisos recientes" description="Las publicaciones de tus canales aparecerán aquí." icon="megaphone" />
          } @else {
            <ul class="grid gap-2 mt-1">
              @for (p of posts.value(); track p.id) {
                <li>
                  <a
                    [routerLink]="['/communication/channels', p.channelId]"
                    class="block rounded-lg border border-line p-3 transition-colors hover:border-primary"
                  >
                    <span class="flex flex-wrap items-center gap-2">
                      <span class="font-medium text-ink-strong truncate">{{ p.channelName }}</span>
                      @if (p.unread) {
                        <span uiBadge tone="new" size="sm">Nuevo</span>
                      }
                      @if (p.requiresConfirmation && !p.confirmed) {
                        <span uiBadge tone="info" size="sm">Por confirmar</span>
                      }
                    </span>
                    <span class="block text-sm text-ink-muted line-clamp-2 mt-1">{{ p.body }}</span>
                    <span class="block text-xs text-ink-muted mt-1">{{ p.author?.name }} · {{ p.createdAt | date: 'short' }}</span>
                  </a>
                </li>
              }
            </ul>
          }
        </div>
      </section>
    } @else {
      <section uiCard aria-labelledby="family-posts-title" [attr.aria-busy]="loading()">
        <div uiCardBody>
          <div class="flex items-center justify-between gap-3">
            <h2 id="family-posts-title" class="text-lg font-semibold text-ink-strong">Avisos de la escuela</h2>
            <a routerLink="/communication/channels" class="link link-primary text-sm">Ver todos</a>
          </div>

          @if (loading()) {
            <div class="mt-2 grid gap-3" data-testid="posts-loading">
              @for (n of [1, 2, 3]; track n) {
                <div class="flex items-center gap-3">
                  <span uiSkeleton class="size-9 shrink-0 rounded-xl"></span>
                  <span class="grid flex-1 gap-1.5">
                    <span uiSkeleton class="h-4 w-1/2 rounded"></span>
                    <span uiSkeleton class="h-3 w-full rounded"></span>
                  </span>
                </div>
              }
            </div>
          } @else if (posts.error()) {
            <div class="mt-2 flex flex-wrap items-center gap-3" role="alert">
              <p class="text-sm text-ink">No pudimos cargar los avisos.</p>
              <button uiButton variant="secondary" size="sm" type="button" (click)="posts.reload()">Reintentar</button>
            </div>
          } @else if (!waiting() && !rest().length) {
            <lib-empty-state title="No hay avisos recientes" description="Las publicaciones de la escuela aparecerán aquí." icon="megaphone" />
          } @else {
            @if (waiting(); as w) {
              <article class="mt-2 rounded-xl border border-new bg-new/10 p-4" data-testid="waiting-post" [attr.aria-label]="'Necesita tu confirmación: ' + w.channelName">
                <p class="mb-2"><span uiBadge tone="new" size="sm">Necesita tu confirmación</span></p>
                <div class="flex items-center gap-3">
                  <ui-channel-tile [scope]="w.channelScope" [targetName]="w.targetName" [courseColor]="w.courseColor" [courseIcon]="w.courseIcon" [compact]="true" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate font-semibold text-ink-strong">{{ w.channelName }}</span>
                    <span class="block text-xs text-ink-muted">{{ when(w.createdAt) }}</span>
                  </span>
                </div>
                <p class="mt-2 text-sm text-ink line-clamp-3">{{ w.body }}</p>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <button uiButton variant="primary" size="sm" type="button" [loading]="confirming() === w.id" (click)="confirm(w)">
                    <ui-icon name="check" /> Confirmar lectura
                  </button>
                  <a uiButton variant="secondary" size="sm" [routerLink]="['/communication/channels', w.channelId]" [queryParams]="{ post: w.id }">Abrir el aviso</a>
                </div>
                @if (confirmError(); as e) {
                  @if (e.id === w.id) {
                    <p class="mt-2 text-sm text-error" role="alert">{{ e.message }}</p>
                  }
                }
              </article>
            }
            @if (rest().length) {
              <ul class="mt-2 grid gap-1" aria-label="Últimos avisos">
                @for (p of rest(); track p.id) {
                  <li>
                    <a
                      [routerLink]="['/communication/channels', p.channelId]"
                      [queryParams]="{ post: p.id }"
                      class="flex items-start gap-3 rounded-lg p-2 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <ui-channel-tile [scope]="p.channelScope" [targetName]="p.targetName" [courseColor]="p.courseColor" [courseIcon]="p.courseIcon" [compact]="true" />
                      <span class="min-w-0 flex-1">
                        <span class="flex items-center gap-2">
                          <span class="truncate text-ink-strong" [class.font-semibold]="p.unread" [class.font-medium]="!p.unread">{{ p.channelName }}</span>
                          @if (p.unread) {
                            <span class="size-2 shrink-0 rounded-full bg-new" data-testid="unread-dot"></span>
                            <span class="sr-only">Sin leer</span>
                          }
                          <span class="ml-auto shrink-0 text-xs text-ink-muted">{{ when(p.createdAt) }}</span>
                        </span>
                        <span class="block text-sm text-ink-muted line-clamp-2">{{ p.body }}</span>
                      </span>
                    </a>
                  </li>
                }
              </ul>
            }
          }
        </div>
      </section>
    }
  `,
})
export class RecentChannelPosts {
  readonly #api = inject(CommunicationApi);

  readonly variant = input<'member' | 'admin'>('member');
  /** Admin variant: section title; the admin home reads "Lo último en canales" without the icon. */
  readonly heading = input('Canales');
  readonly showIcon = input(true);
  /** Member variant: the parent's chosen child (`null` until known); leave unset to read the caller's own channels. */
  readonly studentId = input<string | null | undefined>(undefined);

  readonly posts = httpResource<RecentChannelPost[]>(
    () => {
      const studentId = this.studentId();
      if (studentId === null) return undefined;
      return `/api/v1/communication/channels/recent?take=5${studentId ? `&studentId=${encodeURIComponent(studentId)}` : ''}`;
    },
    { defaultValue: [] },
  );

  /** Posts confirmed from this card, until the next load brings the server's own answer. */
  readonly #confirmed = signal<Record<string, string>>({});
  readonly confirming = signal<string | null>(null);
  readonly confirmError = signal<{ id: string; message: string } | null>(null);

  readonly loading = computed(() => this.studentId() === null || this.posts.status() === 'loading');

  /** Newest first; a post just confirmed here counts as confirmed and read. */
  readonly items = computed(() => {
    const done = this.#confirmed();
    return (this.posts.value() ?? [])
      .map((p) => (done[p.id] ? { ...p, confirmed: true, confirmedAt: done[p.id], unread: false } : p))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });

  /** FR .19: the newest post of the last 30 days that asks for a confirmation the caller hasn't given. */
  readonly waiting = computed(() => {
    const since = Date.now() - WAITING_WINDOW_MS;
    return this.items().find((p) => p.requiresConfirmation && !p.confirmed && new Date(p.createdAt).getTime() >= since) ?? null;
  });

  readonly rest = computed(() => {
    const w = this.waiting();
    return this.items().filter((p) => p.id !== w?.id);
  });

  protected when(iso: string): string {
    return whenText(iso);
  }

  async confirm(post: RecentChannelPost) {
    this.confirming.set(post.id);
    this.confirmError.set(null);
    try {
      const { confirmedAt } = await this.#api.confirm(post.channelId, post.id);
      this.#confirmed.update((m) => ({ ...m, [post.id]: confirmedAt }));
      this.#api.refreshUnread();
    } catch (e) {
      this.confirmError.set({ id: post.id, message: errorMessage(e) });
    } finally {
      this.confirming.set(null);
    }
  }
}
