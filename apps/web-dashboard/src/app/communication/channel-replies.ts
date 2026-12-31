import { AppDatePipe, Button, Composer, MentionSource, MessageBubble, Spinner, UiTable } from '#/ui';
import { ChannelReceipt, ChannelReplyThread, ChannelReplyVisibilityKey } from '@/shared';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, resource, signal } from '@angular/core';
import Auth from '../auth/auth';
import { shownError, ShownError } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { loadErrorText } from '../core/load-error-text';
import { actionError } from './action-error';
import { CommunicationApi } from './communication-api';
import { CHANNELS_TEXTS } from './i18n/channels.texts';

/**
 * COM-003 FR .10 / BR .5: a post's replies. PUBLIC channels show one list; PRIVATE channels show the
 * member their own conversation, and the managers one conversation per member.
 */
@Component({
  selector: 'app-channel-replies',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppDatePipe, MessageBubble, Composer, Spinner, Button],
  template: `
    @if (threads.isLoading() && !threads.hasValue()) {
      <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
    } @else if (threads.error()) {
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-sm text-error" role="alert">{{ threadsError() }}</p>
        <button uiButton variant="ghost" size="sm" type="button" (click)="threads.reload()">{{ t('retry') }}</button>
      </div>
    } @else {
      @if (visibility() === 'PRIVATE' && manager()) {
        <p class="text-xs text-ink-muted mb-2">{{ t('replies.privateNote') }}</p>
      }
      @for (thread of visibleThreads(); track thread.member?.id ?? 'public') {
        <div class="rounded-lg border border-line bg-surface-0 mb-3" [id]="'thread-' + (thread.member?.id ?? 'public')">
          @if (manager() && thread.member) {
            <p class="px-3 pt-2 type-label text-ink-strong">{{ thread.member.name }}</p>
          }
          <div class="p-3 space-y-2">
            @for (r of thread.replies; track r.id) {
              <lib-message-bubble
                [body]="r.body"
                [mentions]="r.mentions"
                [senderName]="r.fromManager ? t('replies.fromManager', { name: r.author?.name ?? '—' }) : (r.author?.name ?? '—')"
                [sentAt]="r.createdAt | appDate: 'dateTime'"
                [mine]="r.author?.id === me()"
              />
            } @empty {
              <p class="text-sm text-ink-muted">{{ t('replies.none') }}</p>
            }
          </div>
          @if (canReply() && (visibility() === 'PUBLIC' || !manager() || thread.member)) {
            <lib-composer
              size="reply"
              class="block"
              [label]="replyLabel(manager() ? thread.member?.name : undefined)"
              [placeholder]="replyLabel(manager() ? thread.member?.name : undefined)"
              [audienceNote]="audienceNote(thread.member?.name)"
              [maxLength]="5000"
              [mentions]="mentions()"
              [busy]="busy()[key(thread.member?.id)] ?? false"
              [error]="errorText(key(thread.member?.id))"
              [value]="drafts()[key(thread.member?.id)] ?? ''"
              (valueChange)="setDraft(thread.member?.id, $event)"
              (submitted)="send($event.body, manager() ? thread.member?.id : undefined, thread.member?.id)"
            />
          }
        </div>
      } @empty {
        @if (!canReply()) {
          <p class="text-sm text-ink-muted">{{ t('replies.none') }}</p>
        }
      }
      @if (showStarter()) {
        <div class="rounded-lg border border-line bg-surface-0">
          <lib-composer
            size="reply"
            class="block"
            [label]="replyLabel(undefined)"
            [placeholder]="replyLabel(undefined)"
            [audienceNote]="audienceNote(undefined)"
            [maxLength]="5000"
            [mentions]="mentions()"
            [busy]="busy()[key(undefined)] ?? false"
            [error]="errorText(key(undefined))"
            [value]="drafts()[key(undefined)] ?? ''"
            (valueChange)="setDraft(undefined, $event)"
            (submitted)="send($event.body)"
          />
        </div>
      }
    }
  `,
})
export class ChannelReplies {
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(CHANNELS_TEXTS);
  #api = inject(CommunicationApi);
  #auth = inject(Auth);

  readonly channelId = input.required<string>();
  readonly postId = input.required<string>();
  readonly manager = input(false);
  readonly canReply = input(false);
  readonly visibility = input<ChannelReplyVisibilityKey>('PRIVATE');
  /** ACA-003 FR .8: the `#` list of the reply boxes; none when the caller can't view assignments. */
  readonly mentions = input<MentionSource | null>(null);
  /** COM-005 FR .13: a member whose conversation to scroll to once the replies are in. */
  readonly focusMember = input<string | null>(null);
  readonly changed = output<void>();

  readonly me = computed(() => this.#auth.user()?.userId ?? null);

  readonly threads = resource({
    params: () => ({ channel: this.channelId(), post: this.postId() }),
    loader: ({ params }): Promise<ChannelReplyThread[]> => this.#api.replies(params.channel, params.post),
  });

  protected readonly threadsError = loadErrorText(
    () => this.threads.error(),
    this.#i18n.language,
    () => this.t('replies.loadError'),
  );

  constructor() {
    const document = inject(DOCUMENT);
    let focused: string | null = null;
    effect(() => {
      const member = this.focusMember();
      if (!member || focused === member || !this.threads.hasValue()) return;
      focused = member;
      setTimeout(() => document.getElementById(`thread-${member}`)?.scrollIntoView?.({ block: 'center' }));
    });
  }

  readonly visibleThreads = computed(() => ((this.threads.hasValue() ? this.threads.value() : null) ?? []).filter((t) => t.replies.length || t.member === null));

  /** A member (or a public channel) with nothing yet: a composer to start. */
  readonly showStarter = computed(
    () => this.canReply() && !this.visibleThreads().length && (this.visibility() === 'PUBLIC' || !this.manager()),
  );

  /** One draft, error and busy flag per conversation (a member's id, or `public`), kept until the server saved. */
  readonly drafts = signal<Record<string, string>>({});
  readonly errors = signal<Record<string, ShownError | null>>({});
  readonly busy = signal<Record<string, boolean>>({});

  key(memberId: string | undefined): string {
    return memberId ?? 'public';
  }

  setDraft(memberId: string | undefined, value: string) {
    this.drafts.update((d) => ({ ...d, [this.key(memberId)]: value }));
  }

  protected replyLabel(member: string | undefined): string {
    return member ? this.#i18n.t('communication.composer.replyTo', { name: member }) : this.#i18n.t('communication.composer.reply');
  }

  protected errorText(key: string): string | null {
    const error = this.errors()[key];
    return error ? shownError(error, this.#i18n) : null;
  }

  /** COM-005 FR .9: who will see the reply. `member` is the name of the conversation's member, if any. */
  audienceNote(member: string | undefined): string {
    if (this.visibility() === 'PUBLIC') return this.t('replies.publicAudience');
    if (this.manager() && member) return this.t('replies.privateWith', { name: member });
    return this.t('replies.privateMine');
  }

  /** Clears the draft only once the server saved the reply; a failure keeps it and shows the error in the box. */
  async send(body: string, threadUserId?: string, memberId?: string) {
    const key = this.key(memberId);
    this.busy.update((b) => ({ ...b, [key]: true }));
    this.errors.update((e) => ({ ...e, [key]: null }));
    const language = this.#i18n.language();
    try {
      await this.#api.reply(this.channelId(), this.postId(), body, threadUserId);
      this.setDraft(memberId, '');
      this.threads.reload();
      this.changed.emit();
    } catch (e) {
      this.errors.update((all) => ({ ...all, [key]: actionError(e, language) }));
    } finally {
      this.busy.update((b) => ({ ...b, [key]: false }));
    }
  }
}

/** COM-003 FR .9: who read and who confirmed a post. */
@Component({
  selector: 'app-channel-receipts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppDatePipe, Spinner, Button, UiTable],
  template: `
    @if (receipts.isLoading() && !receipts.hasValue()) {
      <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
    } @else if (receipts.error()) {
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-sm text-error" role="alert">{{ receiptsError() }}</p>
        <button uiButton variant="ghost" size="sm" type="button" (click)="receipts.reload()">{{ t('retry') }}</button>
      </div>
    } @else {
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <button uiButton size="sm" type="button" [variant]="pendingOnly() ? 'secondary' : 'primary'" (click)="pendingOnly.set(false)">
          {{ t('receipts.all', { count: all().length }) }}
        </button>
        <button uiButton size="sm" type="button" [variant]="pendingOnly() ? 'primary' : 'secondary'" (click)="pendingOnly.set(true)">
          {{ t(requiresConfirmation() ? 'receipts.notConfirmed' : 'receipts.notRead', { count: pending().length }) }}
        </button>
      </div>
      <div class="overflow-x-auto">
        <table uiTable>
          <caption class="sr-only">{{ t('receipts.caption') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ t('receipts.name') }}</th>
              <th scope="col">{{ t('receipt.read') }}</th>
              @if (requiresConfirmation()) {
                <th scope="col">{{ t('receipt.confirmed') }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.user.id) {
              <tr>
                <td>
                  <span class="text-ink-strong">{{ r.user.name }}</span>
                  <span class="block text-xs text-ink-muted">
                    {{ personLine(r) }}
                  </span>
                </td>
                <td>{{ r.readAt ? (r.readAt | appDate: 'dateTime') : '—' }}</td>
                @if (requiresConfirmation()) {
                  <td>{{ r.confirmedAt ? (r.confirmedAt | appDate: 'dateTime') : '—' }}</td>
                }
              </tr>
            } @empty {
              <tr><td class="text-ink-muted" colspan="3">{{ t('receipts.empty') }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
})
export class ChannelReceipts {
  #api = inject(CommunicationApi);
  #i18n = inject(I18n);
  protected readonly t = this.#i18n.area(CHANNELS_TEXTS);

  readonly channelId = input.required<string>();
  readonly postId = input.required<string>();
  readonly requiresConfirmation = input(false);
  /** COM-005 FR .16: open on the members who haven't confirmed (or read); "Todos" goes back to everyone. */
  readonly missingOnly = input(false);

  readonly pendingOnly = linkedSignal(() => this.missingOnly());

  readonly receipts = resource({
    params: () => ({ channel: this.channelId(), post: this.postId() }),
    loader: ({ params }): Promise<ChannelReceipt[]> => this.#api.receipts(params.channel, params.post),
  });

  protected readonly receiptsError = loadErrorText(
    () => this.receipts.error(),
    this.#i18n.language,
    () => this.t('receipts.loadError'),
  );

  readonly all = computed(() => this.receipts.value() ?? []);
  readonly pending = computed(() =>
    this.all().filter((r) => (this.requiresConfirmation() ? !r.confirmedAt : !r.readAt)),
  );
  readonly rows = computed(() => (this.pendingOnly() ? this.pending() : this.all()));

  protected personLine(r: ChannelReceipt): string {
    if (r.kind === 'STUDENT') return this.t('person.student');
    return r.students.length ? this.t('person.parentOf', { children: r.students.join(', ') }) : this.t('person.parent');
  }
}
