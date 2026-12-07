import type { MentionContext } from '@/shared';
import { MentionMatch, findMention } from '#/ui/mention-trigger';
import { ApplicationRef, ComponentRef, createComponent, Directive, DOCUMENT, ElementRef, EnvironmentInjector, inject, Injector, input, OnDestroy } from '@angular/core';
import { Connectivity } from '../core/connectivity';
import { MentionSheet } from './mention-sheet';

/**
 * ACA-003-S07, FR-ACA-003.9: typing `#` in a message box opens the mention sheet instead of a list
 * under the caret (the keyboard would cover it). The same trigger rule as the web's (`findMention`):
 * a `#word` at the start or after a space, line break, `(`, `¿`, `¡` or `"`.
 *
 *   <textarea [mobMention]="{ studentId }" ...></textarea>
 *
 * `null` (or no value) turns it off. Picking replaces `#query` with the bare key and a space, puts the
 * caret after it, gives the box focus back and fires an `input` event, so `[(draft)]` and `(input)`
 * see the change. Closing any other way leaves the text as typed, and the sheet stays shut until the
 * caret leaves that word. Offline the box is read-only (BR-MOB-003.5): no sheet.
 *
 * Only typing and pasting open it, not deleting back to a `#`. The sheet is attached to the page, not
 * to the form around the box, so nothing inside it can submit that form.
 */
@Directive({
  selector: 'textarea[mobMention]',
  host: { '(input)': 'onInput($event)' },
})
export class MentionField implements OnDestroy {
  readonly context = input<MentionContext | null | undefined>(undefined, { alias: 'mobMention' });

  readonly #field = inject<ElementRef<HTMLTextAreaElement>>(ElementRef).nativeElement;
  readonly #connectivity = inject(Connectivity);
  readonly #app = inject(ApplicationRef);
  readonly #env = inject(EnvironmentInjector);
  readonly #injector = inject(Injector);
  readonly #document = inject(DOCUMENT);

  #sheet: ComponentRef<MentionSheet> | null = null;
  #match: MentionMatch | null = null;
  /** The `#` that was closed without a pick: it stays closed while the caret is in that word. */
  #dismissedAt: number | null = null;
  #caretAfterPick: number | null = null;

  protected onInput(event: Event): void {
    const field = this.#field;
    const caret = field.selectionStart;
    const found = caret !== null && caret === field.selectionEnd ? findMention(field.value, caret) : null;
    if (!found) this.#dismissedAt = null;
    const typed = /^insert/.test((event as InputEvent).inputType ?? 'insertText');
    if (!found || !typed || found.start === this.#dismissedAt) return;
    if (!this.context() || this.#connectivity.offline() || field.readOnly) return;
    this.#match = found;
    const sheet = this.#attach();
    sheet.setInput('initialQuery', found.query);
    sheet.setInput('context', this.context());
    // Not `setInput`: it skips a value equal to the last one it set, and the sheet closed itself since.
    sheet.instance.open.set(true);
  }

  #attach(): ComponentRef<MentionSheet> {
    if (this.#sheet) return this.#sheet;
    const sheet = createComponent(MentionSheet, { environmentInjector: this.#env, elementInjector: this.#injector });
    this.#app.attachView(sheet.hostView);
    this.#document.body.appendChild(sheet.location.nativeElement);
    sheet.instance.picked.subscribe((key) => this.#insert(key));
    sheet.instance.closed.subscribe(() => this.#back());
    this.#sheet = sheet;
    return sheet;
  }

  #insert(key: string): void {
    const match = this.#match;
    if (!match) return;
    const field = this.#field;
    // The text may have changed under a slow sheet; take the `#word` where it is now.
    const text = field.value;
    const at = text[match.start] === '#' ? match : findMention(text, Math.min(match.end, text.length));
    if (!at) return;
    const inserted = `${key} `;
    field.value = text.slice(0, at.start) + inserted + text.slice(at.end);
    this.#caretAfterPick = at.start + inserted.length;
    field.setSelectionRange(this.#caretAfterPick, this.#caretAfterPick);
    // `[(draft)]`, ngModel and `(input)` handlers listen to this.
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: inserted }));
    this.#match = null;
  }

  /** The sheet is shut: the message box gets the focus back, with the caret after the key when one was picked. */
  #back(): void {
    const field = this.#field;
    if (this.#caretAfterPick === null) this.#dismissedAt = this.#match?.start ?? null;
    this.#match = null;
    if (field.isConnected) {
      field.focus();
      if (this.#caretAfterPick !== null) field.setSelectionRange(this.#caretAfterPick, this.#caretAfterPick);
    }
    this.#caretAfterPick = null;
  }

  ngOnDestroy(): void {
    if (!this.#sheet) return;
    this.#app.detachView(this.#sheet.hostView);
    this.#sheet.destroy();
    this.#sheet = null;
  }
}
