import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import {
  ComponentRef,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MentionList, mentionOptionId } from './mention-list';
import { MentionOption, MentionSource } from './mention-option';

const WORD = /[\p{L}\p{N}-]/u;
/** What may come right before the trigger: whitespace (line breaks included) or opening punctuation. */
const OPENERS = /[\s(¿¡"]/u;

let nextId = 0;

export interface MentionMatch {
  /** Offset of the trigger character. */
  start: number;
  /** End of the whole word (past the caret when the caret is inside it). */
  end: number;
  /** The text between the trigger and the caret. */
  query: string;
}

/**
 * Where a mention list should be open for this text and caret: the caret sits inside a `#word`
 * (letters, accented ones too, digits and `-`) whose `#` starts the text or follows whitespace or an
 * opening `(`, `¿`, `¡`, `"`. A `#` glued to a word (`C#`) never opens it.
 */
export function findMention(text: string, caret: number, trigger = '#'): MentionMatch | null {
  let from = caret;
  while (from > 0 && WORD.test(text[from - 1])) from--;
  if (from === 0 || text[from - 1] !== trigger) return null;
  const start = from - 1;
  if (start > 0 && !OPENERS.test(text[start - 1])) return null;
  let end = caret;
  while (end < text.length && WORD.test(text[end])) end++;
  return { start, end, query: text.slice(from, caret) };
}

/**
 * Suggestions after `#` in a `<textarea>` or `<input>`. The app passes a `MentionSource`; without one
 * the text box is untouched.
 *
 *   <textarea [uiMentionTrigger]="source" [(ngModel)]="text"></textarea>
 *
 * The list opens under the text box while the caret is inside a `#word` (see `findMention`). Arrow keys
 * move through it (Enter or Tab pick the highlighted row, Esc closes it, leaving `#query` as typed).
 * Picking replaces `#query` with the option's `insertText` and a space, puts the caret after it, and
 * fires an `input` event, so `ngModel`, signal forms and plain `(input)` handlers all see the change.
 *
 * The text box keeps its native role while the list is closed. Open, it is a combobox
 * (`aria-expanded`, `aria-controls`, `aria-activedescendant`); `aria-autocomplete="list"` is always set.
 */
@Directive({
  selector: 'textarea[uiMentionTrigger], input[uiMentionTrigger]',
  host: {
    '[attr.aria-autocomplete]': 'source() ? "list" : null',
    '[attr.role]': 'isOpen() ? "combobox" : null',
    '[attr.aria-haspopup]': 'isOpen() ? "listbox" : null',
    '[attr.aria-expanded]': 'isOpen() ? "true" : null',
    '[attr.aria-controls]': 'isOpen() ? listboxId : null',
    '[attr.aria-activedescendant]': 'activeDescendant()',
    '(input)': 'sync()',
    '(click)': 'sync()',
    '(keyup)': 'onKeyup($event)',
    '(keydown)': 'onKeydown($event)',
    '(blur)': 'close()',
  },
})
export class MentionTrigger {
  readonly source = input<MentionSource | null | undefined>(undefined, { alias: 'uiMentionTrigger' });
  /** The character that starts a mention. */
  readonly mentionChar = input('#');
  /** Emits the option that was inserted. */
  readonly mentionPicked = output<MentionOption>();

  protected readonly listboxId = `ui-mention-list-${nextId++}`;
  private readonly match = signal<MentionMatch | null>(null);
  private readonly active = signal(-1);
  /** The `#` Esc closed; the list stays closed until the caret leaves that word. */
  private dismissedAt: number | null = null;
  private lastQuery: string | null = null;

  protected readonly isOpen = computed(() => !!this.source() && !!this.match());
  protected readonly activeDescendant = computed(() =>
    this.isOpen() && this.active() >= 0 ? mentionOptionId(this.listboxId, this.active()) : null,
  );

  private readonly element = inject<ElementRef<HTMLTextAreaElement | HTMLInputElement>>(ElementRef).nativeElement;
  private readonly overlay = inject(Overlay);
  private overlayRef: OverlayRef | null = null;
  private list: ComponentRef<MentionList> | null = null;

  constructor() {
    // New results start with no row highlighted.
    effect(() => {
      this.source()?.options();
      untracked(() => this.active.set(-1));
    });
    effect(() => {
      const source = this.source();
      const open = this.isOpen();
      const active = this.active();
      const options = source?.options();
      const loading = source?.loading();
      untracked(() => {
        if (!open || !source) return this.detach();
        const list = this.attach();
        list.setInput('options', options);
        list.setInput('loading', loading);
        list.setInput('emptyText', source.emptyText ?? 'Sin resultados');
        list.setInput('active', active);
      });
    });
    inject(DestroyRef).onDestroy(() => this.detach());
  }

  /** Recomputes whether the caret is inside a `#word`. */
  protected sync(): void {
    const source = this.source();
    const caret = this.element.selectionStart;
    const found =
      source && caret !== null && caret === this.element.selectionEnd
        ? findMention(this.element.value, caret, this.mentionChar())
        : null;
    if (!found) this.dismissedAt = null;
    const shown = found && found.start !== this.dismissedAt ? found : null;
    const prev = this.match();
    if (prev?.start === shown?.start && prev?.query === shown?.query && prev?.end === shown?.end) return;
    this.match.set(shown);
    const query = shown?.query ?? null;
    if (query !== this.lastQuery) {
      this.lastQuery = query;
      source?.search(query);
    }
  }

  protected close(): void {
    this.dismissedAt = null;
    this.match.set(null);
    if (this.lastQuery !== null) {
      this.lastQuery = null;
      this.source()?.search(null);
    }
  }

  protected onKeyup(event: Event): void {
    // The caret moved without typing (arrows, Home, End); typing is handled by `input`.
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes((event as KeyboardEvent).key)) this.sync();
  }

  protected onKeydown(e: Event): void {
    const event = e as KeyboardEvent;
    const source = this.source();
    if (!this.isOpen() || !source || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.dismissedAt = this.match()?.start ?? null;
      this.match.set(null);
      this.lastQuery = null;
      source.search(null);
      return;
    }
    const options = source.options();
    // Nothing to move through or pick while loading or empty: the keys keep their usual meaning.
    if (source.loading() || !options.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const from = this.active();
      this.active.set(from < 0 ? (step > 0 ? 0 : options.length - 1) : (from + step + options.length) % options.length);
    } else if ((event.key === 'Enter' || event.key === 'Tab') && this.active() >= 0 && !event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.pick(options[this.active()]);
    }
  }

  private pick(option: MentionOption): void {
    const match = this.match();
    if (!match) return;
    const el = this.element;
    const inserted = `${option.insertText} `;
    el.value = el.value.slice(0, match.start) + inserted + el.value.slice(match.end);
    const caret = match.start + inserted.length;
    el.setSelectionRange(caret, caret);
    this.close();
    // Form bindings (ngModel, signal forms, `(input)`) listen to this event.
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
    this.mentionPicked.emit(option);
  }

  private attach(): ComponentRef<MentionList> {
    if (this.list && this.overlayRef) return this.list;
    const overlayRef = this.overlay.create({
      positionStrategy: this.overlay
        .position()
        .flexibleConnectedTo(this.element)
        .withPositions([
          { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
          { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
        ]),
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      width: this.element.getBoundingClientRect().width || undefined,
      maxWidth: '100vw',
      // In the top layer, so it also shows above a modal dialog.
      usePopover: true,
    });
    const list = overlayRef.attach(new ComponentPortal(MentionList));
    list.setInput('listboxId', this.listboxId);
    list.instance.picked.subscribe((option) => this.pick(option));
    this.overlayRef = overlayRef;
    this.list = list;
    return list;
  }

  private detach(): void {
    this.overlayRef?.dispose();
    this.overlayRef = null;
    this.list = null;
  }
}
