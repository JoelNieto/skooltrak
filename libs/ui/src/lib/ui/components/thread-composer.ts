import { Component, input, output, signal } from '@angular/core';
import { Button } from './button';
import { MentionSource } from './mention-option';
import { MentionTrigger } from './mention-trigger';
import { UiInput } from './field';
import { Icon } from './icon';

@Component({
  selector: 'lib-thread-composer',
  imports: [UiInput, Button, Icon, MentionTrigger],
  template: `
    <form class="flex items-end gap-2 border-t border-line p-2 bg-surface-1" (submit)="onSubmit($event)">
      <textarea
        uiInput
        class="flex-1 resize-none"
        rows="1"
        [placeholder]="placeholder()"
        [attr.aria-label]="placeholder()"
        [disabled]="disabled()"
        [uiMentionTrigger]="mentions()"
        [value]="draft()"
        (input)="onInput($event)"
        (keydown.enter)="onEnter($event)"
      ></textarea>
      <button uiButton variant="primary" type="submit" aria-label="Enviar" title="Enviar" [disabled]="disabled() || !draft().trim()">
        <ui-icon name="send" />
      </button>
    </form>
    @if (mentions()?.hint; as hint) {
      <p class="bg-surface-1 px-3 pb-2 text-xs text-ink-muted">{{ hint }}</p>
    }
  `,
})
export class ThreadComposer {
  placeholder = input<string>('Escribe un mensaje…');
  disabled = input<boolean>(false);
  /** Suggestions after `#` (see `uiMentionTrigger`); its `hint` shows under the text box. */
  mentions = input<MentionSource | null | undefined>();

  draft = signal('');
  send = output<string>();

  onInput(event: Event) {
    const target = event.target as HTMLTextAreaElement | null;
    this.draft.set(target?.value ?? '');
  }

  /** Enter sends; Shift+Enter starts a new line. */
  onEnter(event: Event) {
    // Enter picked a suggestion (uiMentionTrigger) instead.
    if ((event as KeyboardEvent).shiftKey || event.defaultPrevented) return;
    this.onSubmit(event);
  }

  onSubmit(event: Event) {
    event.preventDefault();
    const value = this.draft().trim();
    if (!value) return;
    this.send.emit(value);
    this.draft.set('');
  }
}
