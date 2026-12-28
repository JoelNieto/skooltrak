import { Component, effect, input, signal, inject } from '@angular/core';
import type { Editor } from '@tiptap/core';
import { FormatAction, FormatState, FormatTool, FormatToolbar } from './format-toolbar';
import { UI_TEXT } from '../i18n/ui-i18n';
import { UI_TEXTS_ES } from '../i18n/texts.es';

/** The buttons of the forms' editor: text · lists · headings 2–3 · quote. */
export const EDITOR_TOOLS: FormatTool[][] = [
  [
    { action: 'bold', label: UI_TEXTS_ES.format.bold, icon: 'bold', key: 'B', toggle: true },
    { action: 'italic', label: UI_TEXTS_ES.format.italic, icon: 'italic', key: 'I', toggle: true },
    { action: 'strike', label: UI_TEXTS_ES.format.strike, icon: 'strikethrough', toggle: true },
    { action: 'underline', label: UI_TEXTS_ES.format.underline, icon: 'underline', key: 'U', toggle: true },
  ],
  [
    { action: 'bulletList', label: UI_TEXTS_ES.format.bulletList, icon: 'list', toggle: true },
    { action: 'orderedList', label: UI_TEXTS_ES.format.orderedList, icon: 'list-ordered', toggle: true },
  ],
  [
    { action: 'heading2', label: UI_TEXTS_ES.format.heading2, icon: 'heading-2', toggle: true },
    { action: 'heading3', label: UI_TEXTS_ES.format.heading3, icon: 'heading-3', toggle: true },
  ],
  [{ action: 'blockquote', label: UI_TEXTS_ES.format.blockquote, icon: 'quote', toggle: true }],
];

/**
 * The toolbar of `lib-text-editor`: it is `lib-format-toolbar` (same look, `role="toolbar"`, arrow
 * keys, `aria-pressed`) with the forms' button list, applying each button to the Tiptap editor.
 */
@Component({
  selector: 'lib-editor-menu',
  imports: [FormatToolbar],
  template: `<lib-format-toolbar
    [label]="t('format.textLabel')"
    [tools]="tools"
    [pressed]="pressed()"
    [disabled]="disabled()"
    (activated)="apply($event)"
  />`,
})
export class EditorMenu {
  protected readonly t = inject(UI_TEXT);
  public editor = input.required<Editor>();
  public disabled = input(false);

  protected readonly tools = EDITOR_TOOLS;
  protected readonly pressed = signal<FormatState>({});

  constructor() {
    effect((onCleanup) => {
      const editor = this.editor();
      const refresh = () => this.pressed.set(this.read(editor));
      refresh();
      editor.on('transaction', refresh);
      onCleanup(() => editor.off('transaction', refresh));
    });
  }

  protected apply(action: FormatAction): void {
    const chain = this.editor().chain().focus();
    switch (action) {
      case 'bold': return void chain.toggleBold().run();
      case 'italic': return void chain.toggleItalic().run();
      case 'strike': return void chain.toggleStrike().run();
      case 'underline': return void chain.toggleUnderline().run();
      case 'bulletList': return void chain.toggleBulletList().run();
      case 'orderedList': return void chain.toggleOrderedList().run();
      case 'heading2': return void chain.toggleHeading({ level: 2 }).run();
      case 'heading3': return void chain.toggleHeading({ level: 3 }).run();
      case 'blockquote': return void chain.toggleBlockquote().run();
      default: return;
    }
  }

  private read(editor: Editor): FormatState {
    if (editor.isDestroyed) return {};
    return {
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      strike: editor.isActive('strike'),
      underline: editor.isActive('underline'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      heading2: editor.isActive('heading', { level: 2 }),
      heading3: editor.isActive('heading', { level: 3 }),
      blockquote: editor.isActive('blockquote'),
    };
  }
}
