import {
  AppDatePipe,
  Alert,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  ChannelTile,
  Composer,
  ComposerSubmit,
  Confirmation,
  EmptyState,
  Icon,
  Meter,
  MessageText,
  Spinner,
  Toast,
  Formats,
} from '#/ui';
import { ChannelDetail, ChannelPost, ChannelSummary } from '@/shared';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { actionError, actionErrorText } from './action-error';
import { injectAssignmentMentions } from './assignment-mention-source';
import Auth from '../auth/auth';
import { ChannelReceipts, ChannelReplies } from './channel-replies';
import { closesText, groupChannels, managerRepliesLabel, missingCount, reachChip, replyRuleText, audienceText, reachSentence } from './channels-model';
import { CommunicationApi } from './communication-api';
import { CHANNELS_TEXTS } from './i18n/channels.texts';
import { lastLoaded } from './last-loaded';

const REFRESH_MS = 30_000;

/**
 * COM-003 channel page. Managers publish posts (optionally asking for a read confirmation) and see
 * read and confirmation counts per post (FR .6, .9). Members read, confirm and reply (FR .8, .10).
 * `embedded` shows it inside another page, e.g. a course's Canales tab (ACA-001 FR .26, BR .20): a
 * compact header with "Abrir en pantalla completa" instead of the page header and breadcrumbs.
 */
@Component({
  selector: 'app-channel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppDatePipe,
    Breadcrumbs,
    ChannelTile,
    Meter,
    NgTemplateOutlet,
    Card,
    CardBody,
    Badge,
    Button,
    Icon,
    MessageText,
    Composer,
    Spinner,
    EmptyState,
    Alert,
    ChannelReplies,
    ChannelReceipts,
    RouterLink,
  ],
  template: `
    @if (detail.isLoading() && !shown()) {
      <div class="flex justify-center py-12"><span uiSpinner></span></div>
    } @else if (detail.error() && !shown()) {
      <lib-empty-state
        [title]="refused() ? t('detail.unavailable') : t('detail.loadError')"
        [description]="refused() ? t('detail.unavailableHint') : loadErrorLine()"
        icon="circle-alert"
        color="warning"
        [actionLabel]="t('retry')"
        (action)="detail.reload()"
      />
    } @else if (shown(); as c) {
      <ng-template #chips let-c>
        <div class="flex flex-wrap gap-2" data-testid="channel-chips">
          <span uiBadge size="sm">{{ level(c) }}</span>
          @if (c.assignmentKey) {
            <span uiBadge size="sm" class="font-mono" [attr.aria-label]="t('detail.assignmentKey')">{{ c.assignmentKey }}</span>
          }
          @if (reachLabel(c); as people) {
            <span uiBadge size="sm">{{ people }}</span>
          } @else {
            <span uiBadge size="sm">{{ audience(c) }}</span>
          }
          <span uiBadge size="sm">{{ replyRule(c) }}</span>
          @if (c.closesAt && !c.archived) {
            <!-- COM-003 FR .18: an assignment's Q&A channel closes 3 days after its latest due date. -->
            <span uiBadge tone="warning" size="sm">{{ t('closesOn', { date: (c.closesAt | appDate) }) }}</span>
          }
        </div>
      </ng-template>

      <div class="flex flex-col gap-6 lg:flex-row lg:items-start">
        @if (!embedded()) {
          <!-- COM-005 FR .14: the caller's channels, from 1024 px up; below it the breadcrumb leads back. -->
          <nav
            [attr.aria-label]="t('detail.yourChannels')"
            data-testid="channel-rail"
            class="hidden w-72 shrink-0 overflow-hidden rounded-xl border border-line bg-surface-1 lg:block"
          >
            <a
              routerLink="/communication/channels"
              class="flex items-center gap-1.5 border-b border-line px-4 py-3.5 text-sm font-semibold text-primary hover:bg-surface-2"
            >
              <ui-icon name="chevron-left" />
              {{ t('detail.allChannels') }}
            </a>
            @if (channels.error() && !channelList()) {
              <div class="flex flex-wrap items-center gap-2 px-4 py-3">
                <p class="text-sm text-error" role="alert">{{ railErrorLine() }}</p>
                <button uiButton variant="ghost" size="sm" type="button" (click)="channels.reload()">{{ t('retry') }}</button>
              </div>
            }
            <ul class="flex flex-col gap-0.5 p-2">
              @for (r of rail(); track r.id) {
                <li>
                  <a
                    [routerLink]="['/communication/channels', r.id]"
                    [attr.aria-current]="r.id === c.id ? 'page' : null"
                    class="flex items-center gap-2.5 rounded-lg p-2.5 text-ink-strong hover:bg-surface-2"
                    [class.bg-action-subtle]="r.id === c.id"
                  >
                    <ui-channel-tile [compact]="true" [scope]="r.scope" [targetName]="r.targetName" [courseColor]="r.courseColor" [courseIcon]="r.courseIcon" />
                    <span class="flex min-w-0 flex-1 flex-col">
                      <span class="truncate text-sm font-semibold">{{ r.name }}</span>
                      <span class="truncate text-xs text-ink-muted">{{ railSub(r) }}</span>
                    </span>
                    @if (railCount(r); as n) {
                      <span uiBadge tone="new" size="sm" [attr.aria-label]="n.label" [title]="n.label">{{ n.value }}</span>
                    }
                  </a>
                </li>
              }
            </ul>
          </nav>
        }

        <div class="min-w-0 flex-1">
          @if (embedded()) {
            <header class="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0">
                <h2 class="text-lg font-semibold text-ink-strong">{{ c.name }}</h2>
                @if (c.description) {
                  <p class="text-sm text-ink-muted">{{ c.description }}</p>
                }
              </div>
              <div class="flex flex-wrap gap-2">
                @if (manager()) {
                  <button uiButton variant="ghost" size="sm" type="button" (click)="edit()">
                    <ui-icon name="settings" />
                    {{ t('detail.settings') }}
                  </button>
                }
                <a uiButton variant="ghost" size="sm" [routerLink]="['/communication/channels', c.id]">
                  <ui-icon name="external-link" />
                  {{ t('detail.fullScreen') }}
                </a>
              </div>
            </header>
            <div class="mb-4"><ng-container *ngTemplateOutlet="chips; context: { $implicit: c }" /></div>
          } @else {
            <ui-breadcrumbs
              class="mb-3 block"
              [items]="[
                { label: t('home'), link: '/' },
                { label: t('channels'), link: '/communication/channels' },
                { label: c.name },
              ]"
            />
            <header class="mb-4 flex flex-wrap items-start justify-between gap-4" data-testid="channel-header">
              <div class="flex min-w-0 items-start gap-4">
                <ui-channel-tile [scope]="c.scope" [targetName]="c.targetName" [courseColor]="c.courseColor" [courseIcon]="c.courseIcon" />
                <div class="flex min-w-0 flex-col gap-2">
                  <h1 class="type-heading-lg text-ink-strong">{{ c.name }}</h1>
                  @if (c.description) {
                    <p class="text-sm text-ink-muted">{{ c.description }}</p>
                  }
                  <ng-container *ngTemplateOutlet="chips; context: { $implicit: c }" />
                </div>
              </div>
              @if (manager()) {
                <div class="flex flex-wrap gap-2">
                  <a uiButton variant="secondary" size="sm" [routerLink]="['/communication/channels', c.id, 'members']">
                    <ui-icon name="users-round" />
                    {{ t('members') }}
                  </a>
                  <button uiButton variant="secondary" size="sm" type="button" (click)="edit()">
                    <ui-icon name="settings" />
                    {{ t('detail.settings') }}
                  </button>
                </div>
              }
            </header>
          }

          @if (c.archived) {
            <div uiAlert tone="warning" class="mb-4">
              @if (closedOn(c); as closed) {
                {{ t('detail.closedNotice', { date: (closed | appDate) }) }}
              } @else {
                {{ t('detail.archivedNotice') }}
              }
            </div>
          }

          @if (manager() && !c.archived) {
            <lib-composer
              class="mb-6"
              size="post"
              [placeholder]="composer('communication.composer.announcement', { name: c.name })"
              [initials]="initials()"
              [reach]="reach(c)"
              [mentions]="mentions()"
              [(value)]="draft"
              [(confirm)]="requireConfirmation"
              [busy]="publishing()"
              [error]="publishError()"
              (submitted)="publish($event)"
            />
          }

          <section [attr.aria-label]="t('detail.posts')" class="grid gap-4">
            @for (p of c.posts; track p.id) {
              <article uiCard class="overflow-hidden" [id]="'post-' + p.id" [attr.aria-label]="t('detail.postBy', { name: p.author?.name ?? '—' })">
                <div uiCardBody class="grid gap-3">
                  <header class="flex flex-wrap items-center gap-2 text-sm">
                    <span class="font-semibold text-ink-strong">{{ p.author?.name ?? '—' }}</span>
                    <span class="text-ink-muted">{{ p.createdAt | appDate: 'dateTime' }}</span>
                    @if (!manager() && !p.readAt && unreadIds().has(p.id)) {
                      <span uiBadge tone="new" size="sm">{{ t('detail.new') }}</span>
                    }
                    @if (p.pinned) {
                      <!-- COM-003 FR .17: the opening post of an assignment's Q&A channel. -->
                      <span uiBadge tone="action" size="sm"><ui-icon name="pin" /> {{ t('detail.pinned') }}</span>
                    }
                    @if (p.requiresConfirmation) {
                      <span uiBadge tone="info" size="sm"><ui-icon name="check-check" /> {{ t('detail.asksConfirmation') }}</span>
                    }
                    @if (manager()) {
                      <button
                        uiButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        type="button"
                        class="ml-auto"
                        [attr.aria-label]="t('detail.deletePost')"
                        (click)="remove(p)"
                      >
                        <ui-icon name="trash-2" />
                      </button>
                    }
                  </header>
                  <lib-message-text class="text-ink-strong" [body]="p.body" [mentions]="p.mentions" />
                </div>

                @if (p.stats; as s) {
                  <!-- FR-COM-005.16: what the managers see under each post. -->
                  <footer class="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line bg-surface-2 px-5 py-3.5" data-testid="post-footer">
                    <span class="flex min-w-40 flex-col gap-1">
                      <span class="text-[13px] text-ink-muted"><b class="font-semibold text-ink-strong">{{ t('receipt.read') }}</b> {{ t('receipt.of', { count: s.read, total: s.audience }) }}</span>
                      <ui-meter [value]="s.read" [max]="s.audience" [label]="t('receipt.readOf', { count: s.read, total: s.audience })" [showLabel]="false" tone="action" />
                    </span>
                    @if (p.requiresConfirmation) {
                      <span class="flex min-w-40 flex-col gap-1">
                        <span class="text-[13px] text-ink-muted"><b class="font-semibold text-ink-strong">{{ t('receipt.confirmed') }}</b> {{ t('receipt.of', { count: s.confirmed, total: s.audience }) }}</span>
                        <ui-meter [value]="s.confirmed" [max]="s.audience" [label]="t('receipt.confirmedOf', { count: s.confirmed, total: s.audience })" [showLabel]="false" tone="success" />
                      </span>
                    }
                    @if (missing(p); as n) {
                      <button
                        uiButton
                        variant="ghost"
                        size="sm"
                        type="button"
                        [attr.aria-expanded]="openReceipts() === p.id && missingOnly()"
                        (click)="showReceipts(p.id, true)"
                      >
                        {{ t('detail.whoIsMissing', { count: n }) }}
                      </button>
                    }
                    <button
                      uiButton
                      variant="ghost"
                      size="sm"
                      type="button"
                      [attr.aria-expanded]="openReceipts() === p.id && !missingOnly()"
                      (click)="showReceipts(p.id, false)"
                    >
                      {{ openReceipts() === p.id && !missingOnly() ? t('detail.hideDetail') : t('detail.showDetail') }}
                    </button>
                    @if (p.replyCount || c.canReply) {
                      <button
                        uiButton
                        variant="secondary"
                        size="sm"
                        type="button"
                        class="ml-auto"
                        [attr.aria-expanded]="openReplies() === p.id"
                        (click)="toggle(openReplies, p.id)"
                      >
                        <ui-icon name="message-circle" />
                        {{ p.replyCount ? managerReplies(c, p) : t('detail.noReplies') }}
                        @if (p.toAnswer > 0) {
                          <span class="font-semibold text-new-text">· {{ t('count.toAnswer', { count: p.toAnswer }) }}</span>
                        }
                      </button>
                    }
                  </footer>
                } @else if (!manager() && (p.requiresConfirmation || p.replyCount || c.canReply)) {
                  <!-- FR-COM-005.17: what members see under each post. -->
                  <footer class="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line bg-surface-2 px-5 py-3.5" data-testid="post-footer">
                    @if (p.requiresConfirmation) {
                      @if (p.confirmedAt) {
                        <p class="inline-flex items-center gap-1 text-sm font-medium text-success">
                          <ui-icon name="circle-check" />
                          {{ t('detail.youConfirmed', { date: (p.confirmedAt | appDate), time: (p.confirmedAt | appDate: 'time') }) }}
                        </p>
                      } @else {
                        <p class="w-full text-sm text-ink sm:w-auto">{{ p.author?.name ? t('detail.authorAsks', { name: p.author.name }) : t('detail.teacherAsks') }}</p>
                        <button
                          uiButton
                          variant="primary"
                          size="sm"
                          type="button"
                          class="w-full sm:w-auto"
                          [loading]="confirming() === p.id"
                          (click)="confirm(p)"
                        >
                          <ui-icon name="check" /> {{ t('detail.confirmRead') }}
                        </button>
                      }
                    }
                    @if (p.replyCount || c.canReply) {
                      <button
                        uiButton
                        variant="secondary"
                        size="sm"
                        type="button"
                        class="w-full sm:ml-auto sm:w-auto"
                        [attr.aria-expanded]="openReplies() === p.id"
                        (click)="toggle(openReplies, p.id)"
                      >
                        <ui-icon name="message-circle" />
                        {{ memberReplies(c, p) }}
                      </button>
                    }
                  </footer>
                }

                @if (p.stats && openReceipts() === p.id) {
                  <div class="border-t border-line p-5">
                    <app-channel-receipts
                      [channelId]="c.id"
                      [postId]="p.id"
                      [requiresConfirmation]="p.requiresConfirmation"
                      [missingOnly]="missingOnly()"
                    />
                  </div>
                }
                @if ((p.replyCount || c.canReply) && openReplies() === p.id) {
                  <div class="border-t border-line p-5">
                    <app-channel-replies
                      [channelId]="c.id"
                      [postId]="p.id"
                      [manager]="manager()"
                      [canReply]="c.canReply"
                      [visibility]="c.replyVisibility"
                      [mentions]="mentions()"
                      [focusMember]="post() === p.id ? (thread() ?? null) : null"
                      (changed)="detail.reload(); changed.emit()"
                    />
                  </div>
                }
              </article>
            } @empty {
              <lib-empty-state
                [title]="t('detail.noPosts')"
                [description]="manager() ? t('detail.noPostsManager') : t('detail.noPostsMember')"
                icon="megaphone"
              />
            }
          </section>
        </div>
      </div>
    }
  `,
})
export default class Channel {
  protected readonly formats = inject(Formats);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(CHANNELS_TEXTS);
  protected readonly composer = this.#i18n.t;
  #api = inject(CommunicationApi);
  #router = inject(Router);
  #toast = inject(Toast);
  #auth = inject(Auth);
  #confirmation = inject(Confirmation);
  #document = inject(DOCUMENT);

  /** Route param, or the host's chosen channel when embedded. */
  readonly id = input.required<string>();
  /** ACA-001 BR .20: shown inside another page (no page header or breadcrumbs). */
  readonly embedded = input(false);
  /** Fires once the posts were marked read, so a host can refresh its counts (ACA-001 FR .26). */
  readonly read = output<void>();
  /** Fires after a reply is sent, so a host can refresh counts such as "por responder" (ACA-001 FR .28). */
  readonly changed = output<void>();
  /**
   * COM-005 FR .13 deep link (`?post=…&view=receipts&thread=…`, bound from the URL): open this post's
   * replies, or its receipts with `view=receipts`, and scroll to it. `thread` is a member whose
   * private conversation to scroll to.
   */
  readonly post = input<string>();
  readonly view = input<string>();
  readonly thread = input<string>();

  readonly draft = signal('');
  readonly requireConfirmation = signal(false);
  readonly publishing = signal(false);
  /** FR-COM-005.7: why the last publish failed; shown above the composer's footer, the draft stays. */
  readonly #publishFailure = signal<ShownError | null>(null);
  readonly publishError = computed(() => {
    const error = this.#publishFailure();
    return error && shownError(error, this.#i18n);
  });
  protected readonly initials = this.#auth.userInitials;
  readonly confirming = signal<string | null>(null);
  readonly openReplies = signal<string | null>(null);
  readonly openReceipts = signal<string | null>(null);
  /** FR-COM-005.16: the open receipts list shows only who is missing (*Ver quién falta*). */
  readonly missingOnly = signal(false);
  /** Posts that were unread when the page opened, so the "Nuevo" badge survives marking them read. */
  readonly unreadIds = signal(new Set<string>());

  readonly detail = resource({
    params: () => ({ id: this.id() }),
    loader: ({ params }): Promise<ChannelDetail> => this.#api.channel(params.id),
  });

  /** The channel on screen, kept when a poll fails; everything reads this, as `value()` then throws. */
  protected readonly shown = lastLoaded(() => this.id(), this.detail);
  readonly manager = computed(() => this.shown()?.role === 'MANAGER');
  /** Refused or not there: said without telling which. Anything else is a load that failed. */
  protected readonly refused = computed(() => {
    const error = this.detail.error();
    return error instanceof HttpErrorResponse && (error.status === 403 || error.status === 404);
  });
  protected readonly loadErrorLine = loadErrorText(
    () => this.detail.error(),
    this.#i18n.language,
    () => this.t('checkConnection'),
  );

  /** FR-COM-005.14: the caller's channels for the rail (the list call of COM-005-S04); none when embedded. */
  readonly channels = httpResource<ChannelSummary[]>(() => (this.embedded() ? undefined : '/api/v1/communication/channels'));
  protected readonly channelList = lastLoaded(() => '', this.channels);
  protected readonly railErrorLine = loadErrorText(
    () => this.channels.error(),
    this.#i18n.language,
    () => this.t('list.loadError'),
  );
  readonly rail = computed(() => {
    const list = this.channelList() ?? [];
    return groupChannels(list.filter((c) => !c.archived || c.id === this.id()), this.t).flatMap((g) => g.items);
  });

  /** ACA-003 FR .8, BR .11: `#` suggestions in posts and replies, the channel's course ranked first. */
  protected readonly mentions = injectAssignmentMentions(() => {
    const c = this.shown();
    return { courseId: c?.courseId, schoolId: c?.schoolId };
  });

  constructor() {
    // FR .8: opening the channel marks its posts read.
    let markedFor: string | null = null;
    effect(() => {
      const c = this.shown();
      if (!c || c.role !== 'MEMBER' || markedFor === c.id) return;
      markedFor = c.id;
      this.unreadIds.set(new Set(c.posts.filter((p) => !p.readAt).map((p) => p.id)));
      if (c.unread > 0) void this.#api.markChannelRead(c.id).then(() => this.read.emit());
    });
    // COM-005 FR .13: arriving from the attention panel opens the post once, when it is there.
    let openedFor: string | null = null;
    effect(() => {
      const c = this.shown();
      const target = this.post();
      if (!c || !target || openedFor === `${c.id}:${target}`) return;
      const found = c.posts.find((p) => p.id === target);
      if (!found) return;
      openedFor = `${c.id}:${target}`;
      if (this.view() === 'receipts' && c.role === 'MANAGER') {
        this.missingOnly.set(false);
        this.openReceipts.set(target);
      } else {
        this.openReplies.set(target);
      }
      setTimeout(() => this.#document.getElementById(`post-${target}`)?.scrollIntoView?.({ block: 'center' }));
    });
    const timer = setInterval(() => {
      this.detail.reload();
      this.channels.reload();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** COM-003 BR .11: when a closed channel closed by its close time (not by being archived). */
  closedOn(c: ChannelDetail): string | null {
    return c.closesAt && new Date(c.closesAt) <= new Date() ? c.closesAt : null;
  }

  /** FR-COM-005.15: "31 estudiantes · 54 acudientes" for managers (a side the channel doesn't address is left out). */
  protected reachLabel(c: ChannelDetail) {
    return reachChip(c.reach, this.t);
  }

  /** FR-COM-005.15: "Grupo · Primaria". */
  protected level(c: ChannelDetail) {
    return `${this.t(`scope.${c.scope}`)} · ${c.targetName}`;
  }

  protected audience(c: ChannelDetail) {
    return audienceText(c, this.t);
  }

  protected replyRule(c: ChannelDetail) {
    return replyRuleText(c, this.t);
  }

  /** FR-COM-005.14: an assignment's key and closing date, or the level. */
  protected railSub(c: ChannelSummary) {
    if (!c.assignmentKey) return this.t(`scope.${c.scope}`);
    return [c.assignmentKey, closesText(c, this.formats.current(), this.t)].filter(Boolean).join(' · ');
  }

  /** FR-COM-005.14: members see their unread posts, managers what waits for their answer (accent, BR .10). */
  protected railCount(c: ChannelSummary): { value: number; label: string } | null {
    if (c.role === 'MANAGER') return c.toAnswer > 0 ? { value: c.toAnswer, label: this.t('count.toAnswer', { count: c.toAnswer }) } : null;
    // The open channel was just marked read: its count is not shown while the list is out of date.
    return c.unread > 0 && c.id !== this.id() ? { value: c.unread, label: this.t('count.unread', { count: c.unread }) } : null;
  }

  /** FR-COM-005.16: how many in the audience haven't confirmed (the post asks for it) or read. */
  protected missing(p: ChannelPost) {
    return p.stats ? missingCount(p.stats, p.requiresConfirmation) : 0;
  }

  protected managerReplies(c: ChannelDetail, p: ChannelPost) {
    return managerRepliesLabel(c.replyVisibility, p.conversations, p.replyCount, this.t);
  }

  /** FR-COM-005.17: a member's own count; in a PRIVATE channel it is their conversation with the author. */
  protected memberReplies(c: ChannelDetail, p: ChannelPost) {
    const count = p.replyCount;
    if (!count) return this.t('detail.reply');
    if (c.replyVisibility !== 'PRIVATE') return this.t('detail.replies', { count });
    const name = p.author?.name;
    return name ? this.t('detail.conversationWith', { name, count }) : this.t('detail.conversationWithTeacher', { count });
  }

  /** Opens a post's receipts (everyone, or only who is missing); the same button closes them again. */
  showReceipts(id: string, missingOnly: boolean) {
    if (this.openReceipts() === id && this.missingOnly() === missingOnly) {
      this.openReceipts.set(null);
      return;
    }
    this.missingOnly.set(missingOnly);
    this.openReceipts.set(id);
  }

  toggle(state: ReturnType<typeof signal<string | null>>, id: string) {
    state.set(state() === id ? null : id);
  }

  edit() {
    this.#router.navigate(['/communication/channels', this.id(), 'edit']);
  }

  /** FR-COM-005.6, BR-COM-005.4: "Llega a 31 estudiantes y 54 acudientes" (managers only). */
  protected reach(c: ChannelDetail) {
    return reachSentence(c.reach, this.t);
  }

  /** FR-COM-005.7: the composer clears only once the server saved the post. */
  async publish(post: ComposerSubmit) {
    if (!post.body || this.publishing()) return;
    this.publishing.set(true);
    this.#publishFailure.set(null);
    const language = this.#i18n.language();
    try {
      await this.#api.createPost(this.id(), post.body, post.requiresConfirmation);
      this.draft.set('');
      this.requireConfirmation.set(false);
      this.#toast.showSuccess(this.t('detail.published'));
      this.detail.reload();
    } catch (e) {
      this.#publishFailure.set(actionError(e, language));
    } finally {
      this.publishing.set(false);
    }
  }

  async confirm(post: ChannelPost) {
    this.confirming.set(post.id);
    try {
      await this.#api.confirm(this.id(), post.id);
      this.#api.refreshUnread();
      this.detail.reload();
    } catch (e) {
      this.#toast.showError(actionErrorText(e, this.#i18n));
    } finally {
      this.confirming.set(null);
    }
  }

  async remove(post: ChannelPost) {
    const ok = await firstValueFrom(
      this.#confirmation.confirm({
        title: this.t('detail.deletePost'),
        message: this.t('detail.deleteMessage'),
        confirmText: this.t('delete'),
        severity: 'error',
      }),
    );
    if (!ok) return;
    try {
      await this.#api.deletePost(this.id(), post.id);
      this.detail.reload();
    } catch (e) {
      this.#toast.showError(actionErrorText(e, this.#i18n));
    }
  }
}
