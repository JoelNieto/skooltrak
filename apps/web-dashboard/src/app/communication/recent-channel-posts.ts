import { Badge, Button, Card, CardBody, ChannelTile, EmptyState, Icon, Meter, Skeleton, Spinner, Formats } from '#/ui';
import { RecentChannelPost, whenText } from '@/shared';
import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { CommunicationApi } from './communication-api';
import { NOTICES_TEXTS } from './i18n/notices.texts';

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
 * `manager` (admin home, COM-005 FR .18): *Lo último en canales*, the latest `take` posts of the channels
 * the caller manages, each with the read meter, *confirmaron* when it asks for confirmation and
 * *por responder* (BR-COM-005.8). Accent marks only what waits (BR .10).
 */
@Component({
  selector: 'app-recent-channel-posts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Badge, Button, Card, CardBody, ChannelTile, EmptyState, Icon, Meter, RouterLink, Skeleton, Spinner],
  template: `
    @if (variant() === 'manager') {
      <section uiCard aria-labelledby="manager-posts-title" [attr.aria-busy]="loading()">
        <div uiCardBody>
          <div class="flex items-center justify-between gap-3">
            <h2 id="manager-posts-title" class="text-lg font-semibold text-ink-strong">Lo último en canales</h2>
            <a routerLink="/communication/channels" class="link link-primary text-sm">Ver canales</a>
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
              <p class="text-sm text-ink">No pudimos cargar las publicaciones.</p>
              <button uiButton variant="secondary" size="sm" type="button" (click)="posts.reload()">Reintentar</button>
            </div>
          } @else if (!managerItems().length) {
            <lib-empty-state title="Todavía no hay publicaciones en tus canales" description="Las publicaciones de tus canales aparecerán aquí." icon="megaphone" />
          } @else {
            <ul class="mt-2 grid grid-cols-1 gap-1" aria-label="Últimas publicaciones">
              @for (p of managerItems(); track p.id) {
                <li>
                  <a
                    [routerLink]="['/communication/channels', p.channelId]"
                    [queryParams]="{ post: p.id }"
                    class="flex items-start gap-3 rounded-lg p-2 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <ui-channel-tile [scope]="p.channelScope" [targetName]="p.targetName" [courseColor]="p.courseColor" [courseIcon]="p.courseIcon" [compact]="true" />
                    <span class="min-w-0 flex-1">
                      <span class="flex items-baseline gap-2">
                        <span class="truncate font-medium text-ink-strong">{{ p.channelName }}</span>
                        <span class="ml-auto shrink-0 text-xs text-ink-muted">{{ p.author?.name }} · {{ when(p.createdAt) }}</span>
                      </span>
                      <span class="block text-sm text-ink-muted line-clamp-2">{{ p.body }}</span>
                      @if (p.stats; as s) {
                        <ui-meter class="mt-1" tone="action" [value]="s.read" [max]="s.audience" [label]="s.read + ' de ' + s.audience + ' leyeron'" />
                        @if (p.requiresConfirmation || p.toAnswer > 0) {
                          <span class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            @if (p.requiresConfirmation) {
                              <span class="text-success" data-testid="confirmed">{{ s.confirmed }} confirmaron</span>
                            }
                            @if (p.toAnswer > 0) {
                              <span class="font-medium text-new-text" data-testid="to-answer">{{ p.toAnswer }} por responder</span>
                            }
                          </span>
                        }
                      } @else if (p.toAnswer > 0) {
                        <span class="mt-1 block text-xs font-medium text-new-text" data-testid="to-answer">{{ p.toAnswer }} por responder</span>
                      }
                    </span>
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
            <h2 id="family-posts-title" class="text-lg font-semibold text-ink-strong">{{ t('title') }}</h2>
            <a routerLink="/communication/channels" class="link link-primary text-sm">{{ t('viewAll') }}</a>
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
              <p class="text-sm text-ink">{{ t('loadFailed') }}</p>
              <button uiButton variant="secondary" size="sm" type="button" (click)="posts.reload()">{{ t('retry') }}</button>
            </div>
          } @else if (!waiting() && !rest().length) {
            <lib-empty-state [title]="t('none')" [description]="t('noneText')" icon="megaphone" />
          } @else {
            @if (waiting(); as w) {
              <article class="mt-2 rounded-xl border border-new bg-new/10 p-4" data-testid="waiting-post" [attr.aria-label]="t('needsConfirmationIn', { channel: w.channelName })">
                <p class="mb-2"><span uiBadge tone="new" size="sm">{{ t('needsConfirmation') }}</span></p>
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
                    <ui-icon name="check" /> {{ t('confirm') }}
                  </button>
                  <a uiButton variant="secondary" size="sm" [routerLink]="['/communication/channels', w.channelId]" [queryParams]="{ post: w.id }">{{ t('open') }}</a>
                </div>
                @if (confirmError(); as e) {
                  @if (e.id === w.id) {
                    <p class="mt-2 text-sm text-error" role="alert">{{ e.apiText || t('failed') }}</p>
                  }
                }
              </article>
            }
            @if (rest().length) {
              <ul class="mt-2 grid grid-cols-1 gap-1" [attr.aria-label]="t('latest')">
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
                            <span class="sr-only">{{ t('unread') }}</span>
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
  protected readonly formats = inject(Formats);
  readonly #api = inject(CommunicationApi);
  protected readonly t = inject(I18n).area(NOTICES_TEXTS);

  readonly variant = input<'member' | 'manager'>('member');
  /** How many posts to ask for (the manager card shows 3). */
  readonly take = input(5);
  /** Member variant: the parent's chosen child (`null` until known); leave unset to read the caller's own channels. */
  readonly studentId = input<string | null | undefined>(undefined);

  readonly posts = httpResource<RecentChannelPost[]>(
    () => {
      const studentId = this.studentId();
      if (studentId === null) return undefined;
      return `/api/v1/communication/channels/recent?take=${this.take()}${studentId ? `&studentId=${encodeURIComponent(studentId)}` : ''}`;
    },
    { defaultValue: [] },
  );

  /** Posts confirmed from this card, until the next load brings the server's own answer. */
  readonly #confirmed = signal<Record<string, string>>({});
  readonly confirming = signal<string | null>(null);
  /** `apiText` is empty when the API gave no reason: ours is written when shown. */
  readonly confirmError = signal<{ id: string; apiText: string } | null>(null);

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

  /** Manager variant: the newest `take` posts. */
  readonly managerItems = computed(() => this.items().slice(0, this.take()));

  readonly rest = computed(() => {
    const w = this.waiting();
    return this.items().filter((p) => p.id !== w?.id);
  });

  protected when(iso: string): string {
    return whenText(iso, new Date(), this.formats.language());
  }

  async confirm(post: RecentChannelPost) {
    this.confirming.set(post.id);
    this.confirmError.set(null);
    try {
      const { confirmedAt } = await this.#api.confirm(post.channelId, post.id);
      this.#confirmed.update((m) => ({ ...m, [post.id]: confirmedAt }));
      this.#api.refreshUnread();
    } catch (e) {
      this.confirmError.set({ id: post.id, apiText: apiErrorMessage(e, '') });
    } finally {
      this.confirming.set(null);
    }
  }
}
