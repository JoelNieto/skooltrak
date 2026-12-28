import { booleanAttribute, Component, input, inject } from '@angular/core';
import { MessageMention } from '@/shared';
import { Badge, BadgeTone } from './badge';
import { Icon } from './icon';
import { MessageText } from './message-text';
import { UI_TEXT, UiTextKey } from '../i18n/ui-i18n';

type Urgency = 'ROUTINE' | 'IMPORTANT' | 'EMERGENCY';

const URGENCY_TONE: Record<Urgency, BadgeTone> = {
  ROUTINE: 'neutral',
  IMPORTANT: 'warning',
  EMERGENCY: 'danger',
};

const URGENCY_LABEL: Record<Urgency, UiTextKey | null> = {
  ROUTINE: null,
  IMPORTANT: 'message.important',
  EMERGENCY: 'message.emergency',
};

@Component({
  selector: 'lib-message-bubble',
  imports: [Badge, Icon, MessageText],
  template: `
    @if (chat()) {
      @if (mine()) {
        <!-- Own: right-aligned, at most 72 % wide; links stay readable on the primary fill. -->
        <div class="ml-auto flex max-w-[72%] flex-col items-end gap-1">
          <div
            class="rounded-[18px_18px_4px_18px] bg-primary px-4 py-3 text-base leading-6 text-primary-content [&_a:not(.badge)]:text-primary-content"
          >
            <lib-message-text [body]="body()" [mentions]="mentions()" />
          </div>
          @if (sentAt() || read()) {
            <p class="flex items-center gap-1 text-xs text-ink-muted" data-testid="bubble-meta">
              {{ sentAt() }}
              @if (read()) {
                @if (sentAt()) {
                  <span aria-hidden="true">·</span>
                }
                <span class="inline-flex items-center gap-0.5 text-success"><ui-icon name="check-check" /> {{ t('message.read') }}</span>
              }
            </p>
          }
        </div>
      } @else {
        <div class="flex min-w-0 flex-col items-start gap-1">
          @if (senderName()) {
            <p class="type-caption font-semibold text-ink-strong">{{ senderName() }}</p>
          }
          <div class="rounded-[4px_18px_18px_18px] border border-line bg-surface-1 px-4 py-3 text-base leading-6 text-ink-strong">
            <lib-message-text [body]="body()" [mentions]="mentions()" />
          </div>
          @if (sentAt()) {
            <p class="text-xs text-ink-muted" data-testid="bubble-meta">{{ sentAt() }}</p>
          }
        </div>
      }
    } @else {
    <div class="flex" [class.justify-end]="mine()">
      <div
        class="max-w-[80%] rounded-2xl px-3 py-2 type-body-lg"
        [class]="mine() ? 'bg-primary/20 text-ink-strong' : 'bg-surface-0 text-ink-strong'"
      >
        @if (!mine() && senderName()) {
          <p class="type-caption opacity-80 mb-0.5">{{ senderName() }}</p>
        }
        <lib-message-text [body]="body()" [mentions]="mentions()" />
        <div class="flex items-center gap-2 mt-1">
          @if (urgency() !== 'ROUTINE') {
            <span uiBadge size="sm" [tone]="urgencyTone()">{{ urgencyLabel() }}</span>
          }
          @if (sentAt()) {
            <span class="text-[10px] opacity-70 ml-auto">{{ sentAt() }}</span>
          }
        </div>
      </div>
    </div>
    }
  `,
})
export class MessageBubble {
  protected readonly t = inject(UI_TEXT);
  body = input.required<string>();
  /** ACA-003: the assignment keys of the body this reader may open, drawn as chips. */
  mentions = input<MessageMention[] | null | undefined>([]);
  senderName = input<string>();
  sentAt = input<string>();
  urgency = input<Urgency>('ROUTINE');
  mine = input<boolean>(false);
  /**
   * The conversation layout of the direct messages page (COM-006): own messages right-aligned on the
   * primary colour with the read receipt under them (`read`), the other side's as white bubbles with
   * their name above and the time under. `sentAt` is just the time then.
   */
  chat = input(false, { transform: booleanAttribute });
  /** Chat layout, own messages: the other side has read it ("✓✓ Leído"). */
  read = input(false);

  urgencyTone = () => URGENCY_TONE[this.urgency()];
  urgencyLabel = () => {
    const key = URGENCY_LABEL[this.urgency()];
    return key ? this.t(key) : '';
  };
}
