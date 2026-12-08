import { Component, effect, input, signal } from '@angular/core';
import type { Editor } from '@tiptap/core';
import { FormatAction, FormatState, FormatTool, FormatToolbar } from './format-toolbar';

/** The buttons of the forms' editor: text · lists · headings 2–3 · quote. */
export const EDITOR_TOOLS: FormatTool[][] = [
  [
    { action: 'bold', label: 'Negrita', icon: 'bold', key: 'B', toggle: true },
    { action: 'italic', label: 'Cursiva', icon: 'italic', key: 'I', toggle: true },
    { action: 'strike', label: 'Tachado', icon: 'strikethrough', toggle: true },
    { action: 'underline', label: 'Subrayado', icon: 'underline', key: 'U', toggle: true },
  ],
  [
    { action: 'bulletList', label: 'Lista', icon: 'list', toggle: true },
    { action: 'orderedList', label: 'Lista numerada', icon: 'list-ordered', toggle: true },
  ],
  [
    { action: 'heading2', label: 'Título 2', icon: 'heading-2', toggle: true },
    { action: 'heading3', label: 'Título 3', icon: 'heading-3', toggle: true },
  ],
  [{ action: 'blockquote', label: 'Cita', icon: 'quote', toggle: true }],
];

/**
 * The toolbar of `lib-text-editor`: it is `lib-format-toolbar` (same look, `role="toolbar"`, arrow
 * keys, `aria-pressed`) with the forms' button list, applying each button to the Tiptap editor.
 */
@Component({
  selector: 'lib-editor-menu',
  imports: [FormatToolbar],
  template: `<lib-format-toolbar
    label="Formato del texto"
    [tools]="tools"
    [pressed]="pressed()"
    [disabled]="disabled()"
    (activated)="apply($event)"
  />`,
})
export class EditorMenu {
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
