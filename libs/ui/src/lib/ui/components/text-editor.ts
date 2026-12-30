import {
  Component,
  effect,
  forwardRef,
  input,
  OnDestroy,
  signal,
  ViewEncapsulation,
  inject,
  computed,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { Editor } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import { Table } from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TextAlign from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { TiptapEditorDirective } from 'ngx-tiptap';
import { EditorMenu } from './editor-menu';
import { UI_TEXT } from '../i18n/ui-i18n';

@Component({
  selector: 'lib-text-editor',
  imports: [TiptapEditorDirective, EditorMenu],
  template: `<div class="lib-text-editor-box" [class.lib-text-editor-box--bordered]="bordered()" [class.lib-text-editor-box--disabled]="disabled()">
    <lib-editor-menu class="lib-text-editor-bar" [editor]="editor" [disabled]="disabled()" />
    <tiptap-editor class="lib-text-editor-content" [editor]="editor" />
  </div>`,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => TextEditor),
      multi: true,
    },
  ],
  styles: `
    lib-text-editor {
      display: block;
      width: 100%;
    }
    @reference "tailwindcss";

    .lib-text-editor-box {
      display: flex;
      flex-direction: column;
      font-family: var(--font-sans);
      color: var(--ui-ink);
    }
    .lib-text-editor-box--bordered {
      border: 1px solid var(--ui-line-control);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
      padding: 0.5rem 0.75rem;
      transition: border-color 0.2s var(--ui-ease);
    }
    .lib-text-editor-box--bordered:focus-within {
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-primary) 20%, transparent);
    }
    .lib-text-editor-box--disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .lib-text-editor-bar {
      display: block;
      padding-bottom: 0.5rem;
      margin-bottom: 0.5rem;
      border-bottom: 1px solid var(--ui-line);
    }
    .lib-text-editor-content {
      display: block;
      min-height: 10rem;
    }
    .ProseMirror p.is-editor-empty:first-child::before {
      @apply float-left pointer-events-none h-0;
      color: var(--ui-ink-subtle);
      content: attr(data-placeholder);
    }
    .tiptap ul,
    .tiptap ol {
      list-style: unset;
      padding: 0 1rem;
      margin: 1.25rem 1rem 1.25rem 0.4rem;
    }
    .tiptap ol {
      list-style-type: decimal !important;
    }
    .tiptap {
      font-family: var(--font-sans);
      font-size: 0.875rem;
      outline: none;
    }
    .tiptap code {
      background-color: var(--ui-surface-2);
      color: var(--ui-ink);
    }
    .tiptap mark {
      background-color: var(--ui-action-subtle);
      color: inherit;
    }
    .tiptap h1 {
      @apply text-2xl font-bold;
    }
    .tiptap h2 {
      @apply text-xl font-bold;
    }
    .tiptap h3 {
      @apply text-lg font-bold;
    }
    .tiptap h4 {
      @apply text-base font-bold;
    }
    .tiptap h5 {
      @apply text-sm font-bold;
    }
    .tiptap h6 {
      @apply text-xs font-bold;
    }
    .tiptap blockquote {
      @apply border-l-2 pl-2;
      border-color: var(--ui-line-strong);
    }
    .tiptap table {
      border-collapse: collapse;
      table-layout: fixed;
      width: 100%;
      margin: 0;
      overflow: hidden;
    }
    .tiptap table td,
    .tiptap table th {
      min-width: 1em;
      border: 1px solid var(--ui-line-strong);
      padding: 6px 8px;
      vertical-align: top;
      box-sizing: border-box;
      position: relative;
    }
    .tiptap table th {
      font-weight: bold;
      text-align: left;
      background-color: var(--ui-surface-2);
    }
    .tiptap table .selectedCell:after {
      z-index: 2;
      position: absolute;
      content: '';
      left: 0;
      right: 0;
      top: 0;
      bottom: 0;
      background: color-mix(in oklab, var(--color-primary) 25%, transparent);
      pointer-events: none;
    }
    .tiptap table .column-resize-handle {
      position: absolute;
      right: -2px;
      top: 0;
      bottom: -2px;
      width: 4px;
      background-color: var(--color-primary);
      pointer-events: none;
    }
    .tiptap .tableWrapper {
      overflow-x: auto;
      margin: 1rem 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
})
export class TextEditor implements ControlValueAccessor, OnDestroy {
  /** Draws the box (border, radius, focus ring) around the toolbar and the text. */
  bordered = input<boolean>();
  /** Shown while the text is empty. */
  placeholder = input<string>();
  /**
   * The accessible name of the editable element, which then also says it is a multiline text box. It goes
   * through the editor's own props: attributes set on the element from outside are lost when those change.
   */
  ariaLabel = input<string>();
  readonly #t = inject(UI_TEXT);
  private readonly placeholderText = computed(() => this.placeholder() ?? this.#t('editor.placeholder'));
  protected readonly disabled = signal(false);

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  public editor = new Editor({
    // Kept loaded (H1/H4/H5, highlight, code, tables) so HTML stored before the toolbar shrank still parses and shows.
    extensions: [
      StarterKit,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Placeholder.configure({
        placeholder: () => this.placeholderText(),
      }),
      Highlight,
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    editorProps: { attributes: this.attributes() },
    // Only for what changes the text: moving the cursor in stored HTML that ends in a list or a table makes the
    // editor add an empty paragraph of its own, which nobody typed.
    onUpdate: ({ editor, transaction }) => {
      if (transaction.docChanged) this.onChange(editor.getHTML());
    },
    onBlur: () => this.onTouched(),
  });

  private attributes(label?: string): Record<string, string> {
    return {
      class: 'p-2 focus:border-none outline-none',
      spellcheck: 'true',
      lang: document.documentElement.lang || 'es',
      ...(label && { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label }),
    };
  }

  constructor() {
    effect(() => {
      const label = this.ariaLabel();
      if (label && !this.editor.isDestroyed) this.editor.setOptions({ editorProps: { attributes: this.attributes(label) } });
    });
    // A changed placeholder only shows once the decorations are recomputed.
    effect(() => {
      this.placeholderText();
      if (!this.editor.isDestroyed) this.editor.view.dispatch(this.editor.state.tr);
    });
  }

  writeValue(value: string | null): void {
    const html = value ?? '';
    if (html === this.editor.getHTML()) return;
    this.editor.commands.setContent(html, { emitUpdate: false });
  }
  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
    this.editor.setEditable(!isDisabled);
  }

  ngOnDestroy() {
    this.editor.destroy();
  }
}
