import { AppDatePipe, Button, Composer, MentionSource, MessageBubble, Spinner, UiTable } from '#/ui';
import { ChannelReceipt, ChannelReplyThread, ChannelReplyVisibilityKey } from '@/shared';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, resource, signal } from '@angular/core';
import Auth from '../auth/auth';
import { I18n } from '../core/i18n/i18n';
import { errorMessage } from './channel-form';
import { CommunicationApi } from './communication-api';

/**
 * COM-003 FR .10 / BR .5: a post's replies. PUBLIC channels show one list; PRIVATE channels show the
 * member their own conversation, and the managers one conversation per member.
 */
@Component({
  selector: 'app-channel-replies',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppDatePipe, MessageBubble, Composer, Spinner],
  template: `
    @if (threads.isLoading() && !threads.hasValue()) {
      <div class="flex justify-center py-4"><span uiSpinner size="sm"></span></div>
    } @else {
      @if (visibility() === 'PRIVATE' && manager()) {
        <p class="text-xs text-ink-muted mb-2">Respuestas privadas: cada miembro solo ve su conversación contigo.</p>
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
                [senderName]="(r.author?.name ?? '—') + (r.fromManager ? ' · Administrador del canal' : '')"
                [sentAt]="r.createdAt | appDate: 'dateTime'"
                [mine]="r.author?.id === me()"
              />
            } @empty {
              <p class="text-sm text-ink-muted">Sin respuestas todavía.</p>
            }
          </div>
          @if (canReply() && (visibility() === 'PUBLIC' || !manager() || thread.member)) {
            <lib-composer
              size="reply"
              class="block"
              [label]="manager() && thread.member ? t('communication.composer.replyTo', { name: thread.member.name }) : t('communication.composer.reply')"
              [placeholder]="manager() && thread.member ? t('communication.composer.replyTo', { name: thread.member.name }) : t('communication.composer.reply')"
              [audienceNote]="audienceNote(thread.member?.name)"
              [maxLength]="5000"
              [mentions]="mentions()"
              [busy]="busy()[key(thread.member?.id)] ?? false"
              [error]="errors()[key(thread.member?.id)] ?? null"
              [value]="drafts()[key(thread.member?.id)] ?? ''"
              (valueChange)="setDraft(thread.member?.id, $event)"
              (submitted)="send($event.body, manager() ? thread.member?.id : undefined, thread.member?.id)"
            />
          }
        </div>
      } @empty {
        @if (!canReply()) {
          <p class="text-sm text-ink-muted">Sin respuestas todavía.</p>
        }
      }
      @if (showStarter()) {
        <div class="rounded-lg border border-line bg-surface-0">
          <lib-composer
            size="reply"
            class="block"
            [label]="t('communication.composer.reply')"
            [placeholder]="t('communication.composer.reply')"
            [audienceNote]="audienceNote(undefined)"
            [maxLength]="5000"
            [mentions]="mentions()"
            [busy]="busy()[key(undefined)] ?? false"
            [error]="errors()[key(undefined)] ?? null"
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
  protected readonly t = inject(I18n).t;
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

  readonly visibleThreads = computed(() => (this.threads.value() ?? []).filter((t) => t.replies.length || t.member === null));

  /** A member (or a public channel) with nothing yet: a composer to start. */
  readonly showStarter = computed(
    () => this.canReply() && !this.visibleThreads().length && (this.visibility() === 'PUBLIC' || !this.manager()),
  );

  /** One draft, error and busy flag per conversation (a member's id, or `public`), kept until the server saved. */
  readonly drafts = signal<Record<string, string>>({});
  readonly errors = signal<Record<string, string | null>>({});
  readonly busy = signal<Record<string, boolean>>({});

  key(memberId: string | undefined): string {
    return memberId ?? 'public';
  }

  setDraft(memberId: string | undefined, value: string) {
    this.drafts.update((d) => ({ ...d, [this.key(memberId)]: value }));
  }

  /** COM-005 FR .9: who will see the reply. `member` is the name of the conversation's member, if any. */
  audienceNote(member: string | undefined): string {
    if (this.visibility() === 'PUBLIC') return 'Todos los miembros del canal ven tu respuesta';
    if (this.manager() && member) return `Conversación privada con ${member} · solo la ven ${member} y los docentes del canal`;
    return 'Tu respuesta solo la ven los docentes del canal';
  }

  /** Clears the draft only once the server saved the reply; a failure keeps it and shows the error in the box. */
  async send(body: string, threadUserId?: string, memberId?: string) {
    const key = this.key(memberId);
    this.busy.update((b) => ({ ...b, [key]: true }));
    this.errors.update((e) => ({ ...e, [key]: null }));
    try {
      await this.#api.reply(this.channelId(), this.postId(), body, threadUserId);
      this.setDraft(memberId, '');
      this.threads.reload();
      this.changed.emit();
    } catch (e) {
      this.errors.update((all) => ({ ...all, [key]: errorMessage(e) }));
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
      <p class="text-sm text-error">No se pudo cargar el detalle.</p>
    } @else {
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <button uiButton size="sm" type="button" [variant]="pendingOnly() ? 'secondary' : 'primary'" (click)="pendingOnly.set(false)">
          Todos ({{ all().length }})
        </button>
        <button uiButton size="sm" type="button" [variant]="pendingOnly() ? 'primary' : 'secondary'" (click)="pendingOnly.set(true)">
          {{ requiresConfirmation() ? 'Sin confirmar' : 'Sin leer' }} ({{ pending().length }})
        </button>
      </div>
      <div class="overflow-x-auto">
        <table uiTable>
          <caption class="sr-only">Lecturas de la publicación</caption>
          <thead>
            <tr>
              <th scope="col">Nombre</th>
              <th scope="col">Leído</th>
              @if (requiresConfirmation()) {
                <th scope="col">Confirmado</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.user.id) {
              <tr>
                <td>
                  <span class="text-ink-strong">{{ r.user.name }}</span>
                  <span class="block text-xs text-ink-muted">
                    {{ r.kind === 'STUDENT' ? 'Estudiante' : 'Acudiente' + (r.students.length ? ' de ' + r.students.join(', ') : '') }}
                  </span>
                </td>
                <td>{{ r.readAt ? (r.readAt | appDate: 'dateTime') : '—' }}</td>
                @if (requiresConfirmation()) {
                  <td>{{ r.confirmedAt ? (r.confirmedAt | appDate: 'dateTime') : '—' }}</td>
                }
              </tr>
            } @empty {
              <tr><td class="text-ink-muted" colspan="3">Nadie en esta lista.</td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
})
export class ChannelReceipts {
  #api = inject(CommunicationApi);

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

  readonly all = computed(() => this.receipts.value() ?? []);
  readonly pending = computed(() =>
    this.all().filter((r) => (this.requiresConfirmation() ? !r.confirmedAt : !r.readAt)),
  );
  readonly rows = computed(() => (this.pendingOnly() ? this.pending() : this.all()));
}
