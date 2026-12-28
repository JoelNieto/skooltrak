import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChildren,
  inject,
} from '@angular/core';
import { UiIconName } from '../icons/icons';
import { Button } from './button';
import { Icon } from './icon';
import { UI_TEXT } from '../i18n/ui-i18n';
import { UI_TEXTS_ES } from '../i18n/texts.es';

export type FormatAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'underline'
  | 'bulletList'
  | 'orderedList'
  | 'link'
  | 'mention'
  | 'heading2'
  | 'heading3'
  | 'blockquote';
/** Which toggles are on at the caret (`aria-pressed`). */
export type FormatState = Partial<Record<FormatAction, boolean>>;

/** The shortcut's modifier as the reader's keyboard calls it: "⌘" on Apple devices, else "Ctrl". */
export function modifierKey(): string {
  const platform = typeof navigator === 'undefined' ? '' : (navigator.platform || navigator.userAgent || '');
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘' : 'Ctrl';
}

/** One button of the bar. */
export interface FormatTool {
  action: FormatAction;
  label: string;
  icon: UiIconName;
  /** Ctrl/⌘ + this key. */
  key?: string;
  toggle: boolean;
}

/** The composer's buttons. */
export const COMPOSER_TOOLS: FormatTool[][] = [
  [
    { action: 'bold', label: UI_TEXTS_ES.format.bold, icon: 'bold', key: 'B', toggle: true },
    { action: 'italic', label: UI_TEXTS_ES.format.italic, icon: 'italic', key: 'I', toggle: true },
  ],
  [
    { action: 'bulletList', label: UI_TEXTS_ES.format.bulletList, icon: 'list', toggle: true },
    { action: 'orderedList', label: UI_TEXTS_ES.format.orderedList, icon: 'list-ordered', toggle: true },
    { action: 'link', label: UI_TEXTS_ES.format.link, icon: 'link', key: 'K', toggle: true },
  ],
  [{ action: 'mention', label: UI_TEXTS_ES.format.mention, icon: 'hash', toggle: false }],
];

/**
 * The format bar of `lib-composer` (COM-005 FR .4): *Negrita*, *Cursiva* · *Lista*, *Lista numerada*,
 * *Enlace* · *Asignación*. It only draws and reports: the composer applies the format.
 *
 *   <lib-format-toolbar label="Formato" [pressed]="{ bold: true }" [mention]="true" (activated)="apply($event)" />
 *
 * `role="toolbar"` with one tab stop: Left and Right move between buttons (Home and End jump), and
 * Tab leaves. Toggles carry `aria-pressed`; *Asignación* is a plain button and only exists with
 * `[mention]`. Buttons keep the editor's focus when pressed with a pointer, so the selection stays
 * put. Targets grow to 44 px on touch screens.
 */
@Component({
  selector: 'lib-format-toolbar',
  imports: [Button, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', '(keydown)': 'onKeydown($event)', '(focusin)': 'onFocusin($event)' },
  template: `
    <div role="toolbar" class="toolbar" [attr.aria-label]="label() ?? t('format.label')">
      @for (group of groups(); track $index; let first = $first) {
        @if (!first) {
          <span class="separator" role="separator" aria-orientation="vertical"></span>
        }
        @for (tool of group; track tool.action) {
          <button
            #item
            type="button"
            uiButton
            variant="ghost"
            size="sm"
            iconOnly
            class="tool"
            [attr.data-action]="tool.action"
            [attr.aria-label]="name(tool)"
            [attr.title]="title(tool)"
            [attr.aria-pressed]="tool.toggle ? (pressed()[tool.action] ? 'true' : 'false') : null"
            [attr.tabindex]="isStop(tool) ? 0 : -1"
            [disabled]="disabled()"
            (mousedown)="$event.preventDefault()"
            (click)="activated.emit(tool.action)"
          >
            <ui-icon [name]="tool.icon" />
          </button>
        }
      }
    </div>
  `,
  styles: `
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.125rem;
    }
    .separator {
      align-self: stretch;
      width: 1px;
      margin: 0.375rem 0.25rem;
      background: var(--ui-line);
    }
    .tool {
      color: var(--ui-ink-muted);
    }
    .tool[aria-pressed='true'] {
      background: var(--ui-action-subtle);
      color: var(--ui-action);
    }
    @media (pointer: coarse) {
      .tool {
        width: 2.75rem;
        height: 2.75rem;
        min-height: 2.75rem;
      }
    }
  `,
})
export class FormatToolbar {
  /** Accessible name of the toolbar. */
  readonly label = input<string>();
  protected readonly t = inject(UI_TEXT);
  readonly pressed = input<FormatState>({});
  /** The buttons, in groups (a separator between groups). Defaults to the composer's. */
  readonly tools = input<FormatTool[][]>(COMPOSER_TOOLS);
  /** Shows *Asignación* (the app has a `MentionSource`). */
  readonly mention = input(false);
  readonly disabled = input(false);
  /** The button pressed. The composer decides what it does. */
  readonly activated = output<FormatAction>();

  private readonly items = viewChildren('item', { read: ElementRef<HTMLButtonElement> });
  private readonly stop = signal<FormatAction | null>(null);
  private readonly mod = modifierKey();

  protected readonly groups = computed(() =>
    this.tools().map((group) => group.filter((tool) => tool.action !== 'mention' || this.mention())).filter((g) => g.length),
  );

  protected isStop(tool: FormatTool): boolean {
    return (this.stop() ?? this.groups()[0]?.[0]?.action) === tool.action;
  }

  /** The built-in buttons follow the language; a caller's own `tools` keep the label they came with. */
  protected name(tool: FormatTool): string {
    return tool.label === UI_TEXTS_ES.format[tool.action] ? this.t(`format.${tool.action}`) : tool.label;
  }

  protected title(tool: FormatTool): string {
    return tool.key ? `${this.name(tool)} (${this.mod} + ${tool.key})` : this.name(tool);
  }

  protected onFocusin(event: FocusEvent): void {
    const action = (event.target as HTMLElement).dataset['action'] as FormatAction | undefined;
    if (action) this.stop.set(action);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const buttons = this.items().map((i) => i.nativeElement);
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (at < 0 || !buttons.length) return;
    const to =
      event.key === 'ArrowRight' ? (at + 1) % buttons.length
      : event.key === 'ArrowLeft' ? (at - 1 + buttons.length) % buttons.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1
      : -1;
    if (to < 0) return;
    event.preventDefault();
    buttons[to].focus();
  }
}
