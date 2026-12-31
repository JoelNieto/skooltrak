import { Meter, Skeleton, Formats } from '#/ui';
import { agoText, ChannelAttention } from '@/shared';
import { ChangeDetectionStrategy, Component, computed, input, output, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n/i18n';
import { CHANNELS_TEXTS } from './i18n/channels.texts';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * COM-005 FR .13: *Esperan tu respuesta* and *Falta confirmar*, the side panel of the channels page
 * for managers. A card with nothing to show is left out; while loading it shows skeleton lines, and
 * when the data failed to load (`attention` stays null) nothing shows, so the list isn't blocked.
 */
@Component({
  selector: 'app-channels-attention',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Meter, Skeleton],
  template: `
    @if (loading()) {
      <section class="rounded-xl border border-line bg-surface-1 p-5" [attr.aria-label]="t('attention.loading')" aria-busy="true">
        <span uiSkeleton class="mb-4 block h-5 w-44 rounded"></span>
        @for (n of [1, 2, 3]; track n) {
          <span uiSkeleton class="mb-3 block h-4 w-full rounded"></span>
        }
      </section>
    } @else if (data(); as a) {
      @if (a.toAnswer.items.length) {
        <section class="rounded-xl border border-line bg-surface-1 p-5" aria-labelledby="attention-to-answer">
          <h2 id="attention-to-answer" class="type-heading-md text-ink-strong">{{ t('attention.toAnswer') }}</h2>
          <ul class="mt-3 flex flex-col gap-2">
            @for (item of a.toAnswer.items; track item.postId + item.createdAt) {
              <li>
                <a
                  [routerLink]="['/communication/channels', item.channelId]"
                  [queryParams]="toAnswerParams(item)"
                  class="flex flex-col gap-1 rounded-lg border border-line p-3 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span class="truncate text-[13px] text-ink-muted">{{ item.channelName }}</span>
                  <span class="line-clamp-2 text-sm text-ink-strong">
                    @if (item.author) {
                      <b class="font-semibold">{{ item.author.name }}</b>
                    }
                    {{ item.preview }}
                  </span>
                  <time class="text-xs" [class]="stale(item.createdAt) ? 'font-medium text-new-text' : 'text-ink-muted'" [attr.datetime]="item.createdAt">
                    {{ age(item.createdAt) }}
                  </time>
                </a>
              </li>
            }
          </ul>
          <button type="button" class="mt-3 text-sm font-semibold text-primary hover:underline" (click)="viewAll.emit()">
            {{ a.toAnswer.total === 1 ? t('attention.viewAllOne') : t('attention.viewAll', { total: a.toAnswer.total }) }}
          </button>
        </section>
      }
      @if (a.unconfirmed.length) {
        <section class="rounded-xl border border-line bg-surface-1 p-5" aria-labelledby="attention-unconfirmed">
          <h2 id="attention-unconfirmed" class="type-heading-md text-ink-strong">{{ t('attention.unconfirmed') }}</h2>
          <ul class="mt-3 flex flex-col gap-3">
            @for (item of a.unconfirmed; track item.postId) {
              <li>
                <a
                  [routerLink]="['/communication/channels', item.channelId]"
                  [queryParams]="{ post: item.postId, view: 'receipts' }"
                  class="flex flex-col gap-1 rounded-lg p-1 -m-1 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span class="truncate text-[13px] text-ink-muted">{{ item.channelName }}</span>
                  <span class="flex items-baseline justify-between gap-2 text-sm">
                    <span class="line-clamp-2 text-ink-strong">{{ item.preview }}</span>
                    <span class="shrink-0 text-ink-muted">{{ t('receipt.of', { count: item.confirmed, total: item.audience }) }}</span>
                  </span>
                  <ui-meter [value]="item.confirmed" [max]="item.audience" [label]="t('receipt.confirmedOf', { count: item.confirmed, total: item.audience })" [showLabel]="false" tone="success" />
                </a>
              </li>
            }
          </ul>
          <p class="mt-3 text-xs text-ink-muted">{{ t('attention.reminder') }}</p>
        </section>
      }
    }
  `,
  host: { class: 'flex flex-col gap-4', '[hidden]': '!loading() && !visible()' },
})
export class ChannelsAttention {
  protected readonly t = inject(I18n).area(CHANNELS_TEXTS);
  protected readonly formats = inject(Formats);
  /** The panel's data; null when there is none yet or it couldn't be loaded. */
  readonly data = input<ChannelAttention | null>(null);
  readonly loading = input(false);
  /** *Ver las N*: the host applies the *Por responder* filter. */
  readonly viewAll = output<void>();

  readonly visible = computed(() => {
    const a = this.data();
    return !!a && (a.toAnswer.items.length > 0 || a.unconfirmed.length > 0);
  });

  age(iso: string) {
    return agoText(iso, new Date(), this.formats.language());
  }

  /** BR-COM-005.10: waiting for more than 24 h shows in accent text (the age is still in words). */
  stale(iso: string) {
    return Date.now() - new Date(iso).getTime() > DAY_MS;
  }

  /** The post's replies, and the member's conversation when it is a PRIVATE channel's. */
  toAnswerParams(item: { postId: string; threadUserId: string | null }) {
    return item.threadUserId ? { post: item.postId, thread: item.threadUserId } : { post: item.postId };
  }
}
