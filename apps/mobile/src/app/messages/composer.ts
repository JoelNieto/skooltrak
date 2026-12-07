import { Alert } from '#/ui/alert';
import { Icon } from '#/ui/icon';
import { Spinner } from '#/ui/spinner';
import type { MentionContext } from '@/shared';
import { booleanAttribute, Component, ElementRef, inject, input, model, output, viewChild } from '@angular/core';
import { Connectivity, OFFLINE_ACTION } from '../core/connectivity';
import { MentionField } from './mention-field';

/**
 * The message box under a conversation or a post's replies (MOB-003-S03, BR-MOB-003.9). The parent
 * owns the text (`[(draft)]`) and clears it only once the server saved the message, so a failed send
 * leaves it in the box for a retry; nothing is queued (BR-MOB-003.5). On a phone, Enter adds a line:
 * only *Enviar* sends. With `mentions` (the child, or the channel's course and school), typing `#` opens
 * the sheet to mention an assignment (ACA-003-S07). `pinned` keeps it above the tab bar, as the design's conversation screen does.
 */
@Component({
  selector: 'mob-composer',
  imports: [Alert, Icon, MentionField, Spinner],
  host: { '[class.pinned]': 'pinned()' },
  template: `
    @if (connectivity.offline()) {
      <p class="offline-note" data-testid="offline-note">{{ offlineAction }}</p>
    } @else if (failed()) {
      <div uiAlert tone="danger" class="failed" role="alert">
        <ui-icon name="circle-alert" />
        <span>{{ failed() }}</span>
      </div>
    }
    <form class="box" (submit)="submit($event)">
      <textarea
        #field
        class="field"
        rows="1"
        maxlength="5000"
        [attr.aria-label]="label()"
        [placeholder]="placeholder()"
        [mobMention]="mentions()"
        [value]="draft()"
        [readOnly]="sending() || connectivity.offline()"
        (input)="onInput($event)"
      ></textarea>
      <button
        type="submit"
        class="send"
        aria-label="Enviar"
        [attr.aria-busy]="sending() || null"
        [disabled]="sending() || !draft().trim() || connectivity.offline()"
      >
        @if (sending()) {
          <span uiSpinner size="sm" label="Enviando"></span>
        } @else {
          <ui-icon name="send" />
        }
      </button>
    </form>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    :host(.pinned) {
      position: fixed;
      /* Above the tabs, or on the screen's edge when a conversation hides them (FR-MOB-003.18). */
      inset: auto 0 var(--mob-composer-bottom, calc(env(safe-area-inset-bottom) + 3.8125rem)) 0;
      z-index: 9;
      padding: 0.625rem 0.75rem calc(0.625rem + var(--mob-composer-pad, 0px));
      border-top: 1px solid var(--ui-line);
      background: var(--ui-surface-1);
      /* FR-MOB-001.20: moves with the tab bar when it slides. */
      transition:
        bottom 0.22s var(--ui-ease),
        padding-bottom 0.22s var(--ui-ease);
    }
    .offline-note {
      margin: 0;
      font-size: 0.8125rem;
      color: var(--ui-ink-muted);
    }
    .box {
      display: flex;
      align-items: flex-end;
      gap: 0.5rem;
    }
    .field {
      flex: 1;
      min-height: 2.75rem;
      max-height: 7.5rem;
      padding: 0.625rem 1rem;
      border: 1px solid var(--ui-line-control);
      border-radius: 1.375rem;
      background: var(--ui-surface-0);
      color: inherit;
      font: inherit;
      font-size: 1rem;
      line-height: 1.375rem;
      resize: none;
    }
    .field:focus-visible {
      outline: 2px solid var(--ui-action);
      outline-offset: 1px;
    }
    .send {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 9999px;
      background: var(--ui-action);
      color: var(--ui-action-content);
      font-size: 1.25rem;
    }
    .send:disabled {
      opacity: 0.5;
    }
  `,
})
export class Composer {
  readonly draft = model('');
  readonly sending = input(false);
  /** The failure to show above the box (the server's words, or "No se pudo enviar…"). */
  readonly failed = input<string | null>(null);
  readonly placeholder = input('Escribe un mensaje…');
  readonly label = input('Mensaje');
  /** Turns on the `#` sheet and ranks it (ACA-003-S07); without it `#` is just a character. */
  readonly mentions = input<MentionContext | null>(null);
  readonly pinned = input(false, { transform: booleanAttribute });
  readonly send = output<string>();

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');
  /** FR-MOB-003.11: offline, the box is read-only and says why (nothing is queued, BR-MOB-003.5). */
  protected readonly connectivity = inject(Connectivity);
  protected readonly offlineAction = OFFLINE_ACTION;

  protected onInput(event: Event): void {
    const el = event.target as HTMLTextAreaElement;
    this.draft.set(el.value);
    // Grow with the text up to four lines (max-height), then scroll inside.
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const body = this.draft().trim();
    if (body && !this.sending()) this.send.emit(body);
  }

  /** Back to one line once the parent cleared a sent message. */
  reset(): void {
    const el = this.field()?.nativeElement;
    if (el) el.style.height = '';
  }
}
