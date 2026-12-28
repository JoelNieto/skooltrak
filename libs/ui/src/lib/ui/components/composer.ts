import { Overlay, OverlayRef, FlexibleConnectedPositionStrategy } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  InjectionToken,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
  booleanAttribute,
} from '@angular/core';
import { isSafeUrl } from '@/shared';
import { Editor, Extension, mergeAttributes, Node as TiptapNode } from '@tiptap/core';
import { Placeholder, UndoRedo } from '@tiptap/extensions';
import type { Node as PMNode } from '@tiptap/pm/model';
import { PluginKey } from '@tiptap/pm/state';
import Link from '@tiptap/extension-link';
import StarterKit from '@tiptap/starter-kit';
import Suggestion from '@tiptap/suggestion';
import { Button } from './button';
import { messageToDoc, serializeDoc } from './composer-serializer';
import { UiChoice, UiInput, UiToggle } from './field';
import { FormatAction, FormatState, FormatToolbar, modifierKey } from './format-toolbar';
import { Icon } from './icon';
import { MentionList, mentionOptionId } from './mention-list';
import { MentionOption, MentionSource } from './mention-option';
import { findMention } from './mention-trigger';
import { MessageText } from './message-text';
import { UI_TEXT } from '../i18n/ui-i18n';

/** Where the composer is used: the post box (COM-005 S02) or a reply / direct message (COM-005 S03). */
export type ComposerSize = 'post' | 'reply';

/**
 * Is the main pointer a finger (`(pointer: coarse)`)? Read at each Enter, never at startup, so the answer
 * follows the device. On touch Enter adds a line and only the button sends (BR-MOB-003.9). Tests replace it.
 */
export const COMPOSER_COARSE_POINTER = new InjectionToken<() => boolean>('COMPOSER_COARSE_POINTER', {
  providedIn: 'root',
  factory: () => () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
});

/** What `submitted` carries: the body as BR .1 text and whether readers must confirm they read it. */
export interface ComposerSubmit {
  body: string;
  requiresConfirmation: boolean;
}

const DOMAIN = /^(?:www\.)?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?:[/?#]\S*)?$/u;
const EMAIL = /^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/;

/** The address as typed → a safe https, http or mailto address, or null. `www.x.edu` and `ana@x.edu` are completed. */
export function normalizeLink(input: string): string | null {
  const url = input.trim();
  if (isSafeUrl(url)) return url;
  if (EMAIL.test(url) && isSafeUrl(`mailto:${url}`)) return `mailto:${url}`;
  if (DOMAIN.test(url) && isSafeUrl(`https://${url}`)) return `https://${url}`;
  return null;
}

/** One level of list items, each a single paragraph: no nesting, so Tab keeps its job of moving focus. */
const ListItem = TiptapNode.create({
  name: 'listItem',
  content: 'paragraph',
  defining: true,
  parseHTML: () => [{ tag: 'li' }],
  renderHTML: ({ HTMLAttributes }) => ['li', mergeAttributes(HTMLAttributes), 0],
  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
      Backspace: () => {
        const { selection } = this.editor.state;
        return selection.empty && selection.$from.parentOffset === 0 ? this.editor.commands.liftListItem(this.name) : false;
      },
    };
  },
});

/** A line break (`\n` in the stored text). Shift+Enter only: Ctrl/⌘+Enter publishes. Not inside lists (one line per item). */
const HardBreak = TiptapNode.create({
  name: 'hardBreak',
  inline: true,
  group: 'inline',
  selectable: false,
  linebreakReplacement: true,
  parseHTML: () => [{ tag: 'br' }],
  renderHTML: ({ HTMLAttributes }) => ['br', mergeAttributes(HTMLAttributes)],
  renderText: () => '\n',
  addKeyboardShortcuts() {
    return {
      'Shift-Enter': () => this.editor.isActive('listItem') || this.editor.commands.insertContent({ type: this.name }),
    };
  },
});

let nextId = 0;

/**
 * Writing box for a channel post (COM-005 FR .3 to .7): bold, italic, lists, links and `#` assignment
 * suggestions in Tiptap, stored as the BR .1 text that `lib-message-text` reads.
 *
 *   <lib-composer
 *     size="post"
 *     label="Mensaje"
 *     placeholder="Escribe un aviso para 6.° A…"
 *     initials="MG"
 *     reach="Llega a 31 estudiantes y 54 acudientes"
 *     [mentions]="assignments"
 *     [(value)]="draft"
 *     [(confirm)]="requireConfirmation"
 *     [busy]="publishing()"
 *     [error]="publishError()"
 *     (submitted)="publish($event)"
 *   >
 *     <app-urgency composerFooterExtra />   // optional: sits left of Publicar
 *   </lib-composer>
 *
 * At rest it is one line (initials and the placeholder); it expands on focus and stays expanded while it
 * holds a draft. `value` is the stored text: set it from outside to load a draft, `''` to clear. The
 * composer never clears itself: the parent clears `value` and `confirm` once the server saved the post, so
 * a failure keeps the draft and the switch and shows `error` above the footer.
 *
 * `size="reply"` (COM-005 S03, replies, direct messages and the inbox) is one rounded box that grows to
 * 6 lines, an *Aa* button that shows the toolbar above it and a round *Enviar* button; no initials, switch,
 * reach or preview. Enter sends and Shift+Enter adds a line, except on touch devices (`(pointer: coarse)`)
 * where Enter adds a line and only the button sends. `audienceNote` (or `[composerAbove]`) goes above the box.
 *
 * The editor only knows the BR .1 subset: pasted HTML is reduced to bold, italic, lists and links.
 * Shortcuts: Ctrl/⌘ + B, I, K (link), Enter with Ctrl/⌘ publishes. The editor is a `textbox` that becomes
 * a `combobox` while the `#` list is open, like `uiMentionTrigger`.
 */
@Component({
  selector: 'lib-composer',
  imports: [Button, FormatToolbar, Icon, MessageText, UiChoice, UiToggle, UiInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'lib-composer',
    '[attr.data-size]': 'size()',
    '[class.lib-composer--expanded]': 'expanded()',
    '[class.lib-composer--disabled]': 'disabled()',
    '(focusin)': 'hasFocus.set(true)',
    '(focusout)': 'onFocusout($event)',
  },
  template: `
    @if (size() === 'reply') {
      <ng-content select="[composerAbove]" />
      @if (audienceNote(); as note) {
        <p class="lib-composer-audience">{{ note }}</p>
      }
      @if (formatOpen()) {
        <lib-format-toolbar
          class="lib-composer-reply-tools"
          [label]="t('composer.formatLabel')"
          [pressed]="pressed()"
          [mention]="!!mentions()"
          [disabled]="disabled()"
          (activated)="apply($event)"
        />
      }
    } @else if (expanded()) {
      <div class="lib-composer-bar">
        <lib-format-toolbar
          [label]="t('composer.formatLabel')"
          [pressed]="pressed()"
          [mention]="!!mentions()"
          [disabled]="disabled() || previewing()"
          (activated)="apply($event)"
        />
        <button
          type="button"
          uiButton
          variant="ghost"
          size="sm"
          class="lib-composer-preview"
          [attr.aria-pressed]="previewing()"
          [disabled]="disabled()"
          (click)="previewing.set(!previewing())"
        >
          <ui-icon [name]="previewing() ? 'eye-off' : 'eye'" />
          {{ t('composer.preview') }}
        </button>
      </div>
    }

    @if (linkOpen()) {
      <form class="lib-composer-link" role="group" [attr.aria-label]="t('composer.link')" (submit)="applyLink($event)" (keydown.escape)="closeLink(true)">
        <input
          #linkField
          uiInput
          size="sm"
          type="text"
          inputmode="url"
          autocomplete="off"
          [attr.aria-label]="t('composer.linkAddress')"
          placeholder="https://…"
          [attr.aria-invalid]="linkError() ? 'true' : null"
          [attr.aria-describedby]="linkError() ? linkErrorId : null"
          [value]="linkValue()"
          (input)="linkValue.set(linkField.value); linkError.set(false)"
        />
        <button type="submit" uiButton variant="primary" size="sm">{{ t('composer.linkApply') }}</button>
        @if (linkHasLink()) {
          <button type="button" uiButton variant="ghost" size="sm" (click)="removeLink()">{{ t('composer.linkRemove') }}</button>
        }
        <button type="button" uiButton variant="ghost" size="sm" (click)="closeLink(true)">{{ t('common.cancel') }}</button>
        @if (linkError()) {
          <p class="lib-composer-link-error" role="alert" [id]="linkErrorId">{{ t('composer.linkError') }}</p>
        }
      </form>
    }

    <div class="lib-composer-row">
      @if (size() === 'reply') {
        <button
          type="button"
          uiButton
          variant="ghost"
          size="sm"
          iconOnly
          class="lib-composer-aa"
          [attr.aria-label]="t('composer.format')"
          [attr.title]="t('composer.format')"
          [attr.aria-pressed]="formatOpen()"
          [disabled]="disabled()"
          (click)="formatOpen.set(!formatOpen())"
        >
          <span aria-hidden="true">Aa</span>
        </button>
      } @else {
        <span class="lib-composer-initials" aria-hidden="true">{{ initials() }}</span>
      }
      <div class="lib-composer-field">
        <div #editorHost class="lib-composer-editor" [hidden]="previewing()"></div>
        @if (previewing()) {
          <div class="lib-composer-preview-box" role="region" [attr.aria-label]="t('composer.previewRegion')">
            @if (body()) {
              <lib-message-text [body]="body()" />
            } @else {
              <p class="lib-composer-muted">{{ t('composer.previewEmpty') }}</p>
            }
          </div>
        }
      </div>
      @if (size() === 'reply') {
        <button
          type="button"
          uiButton
          variant="primary"
          size="sm"
          iconOnly
          class="lib-composer-send"
          [attr.aria-label]="t('composer.send')"
          [attr.title]="t('composer.send')"
          [loading]="busy()"
          [disabled]="!canSubmit()"
          (click)="submit()"
        >
          @if (!busy()) {
            <ui-icon name="send" />
          }
        </button>
      }
    </div>

    @if (size() === 'reply') {
      @if (mentions()?.hint; as hint) {
        @if (hintShown()) {
          <p class="lib-composer-note" [id]="hintId">{{ hint }}</p>
        }
      }
      @if (showCounter()) {
        <p class="lib-composer-note" [class.lib-composer-over]="over()" role="status">
          {{ count() }} / {{ maxLength() }}@if (over()) {
            · {{ t(count() - maxLength() === 1 ? 'composer.overSendOne' : 'composer.overSendMany', { count: count() - maxLength() }) }}
          }
        </p>
      }
      @if (error(); as message) {
        <p class="lib-composer-error" role="alert"><ui-icon name="circle-alert" /> {{ message }}</p>
      }
    } @else if (expanded()) {
      @if (mentions()?.hint; as hint) {
        @if (!previewing()) {
          <p class="lib-composer-note" [id]="hintId">{{ hint }}</p>
        }
      }
      @if (showCounter()) {
        <p class="lib-composer-note" [class.lib-composer-over]="over()" role="status">
          {{ count() }} / {{ maxLength() }}@if (over()) {
            · {{ t(count() - maxLength() === 1 ? 'composer.overPublishOne' : 'composer.overPublishMany', { count: count() - maxLength() }) }}
          }
        </p>
      }
      @if (error(); as message) {
        <p class="lib-composer-error" role="alert"><ui-icon name="circle-alert" /> {{ message }}</p>
      }
      <div class="lib-composer-footer">
        <ui-choice [label]="t('composer.confirmRead')">
          <input
            uiToggle
            type="checkbox"
            [checked]="confirm()"
            [disabled]="disabled() || busy()"
            (change)="confirm.set(toggleInput.checked)"
            #toggleInput
          />
        </ui-choice>
        @if (reach(); as text) {
          <span class="lib-composer-reach">{{ text }}</span>
        }
        <span class="lib-composer-spacer"></span>
        <span class="lib-composer-shortcut">{{ mod }} + Enter</span>
        <ng-content select="[composerFooterExtra]" />
        <button
          type="button"
          uiButton
          variant="primary"
          [attr.aria-keyshortcuts]="mod === '⌘' ? 'Meta+Enter' : 'Control+Enter'"
          [loading]="busy()"
          [disabled]="!canSubmit()"
          (click)="submit()"
        >
          <ui-icon name="send" /> {{ t('composer.publish') }}
        </button>
      </div>
    }
  `,
  styles: `
    .lib-composer {
      display: block;
      border: 1px solid var(--ui-line-control);
      border-radius: var(--radius-box);
      background: var(--ui-surface-1);
      padding: 0.5rem 0.75rem;
      transition: border-color 0.2s var(--ui-ease);
    }
    .lib-composer:focus-within {
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-primary) 20%, transparent);
    }
    .lib-composer--disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .lib-composer-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem 0.5rem;
      padding-bottom: 0.5rem;
      margin-bottom: 0.5rem;
      border-bottom: 1px solid var(--ui-line);
    }
    .lib-composer-preview[aria-pressed='true'] {
      background: var(--ui-action-subtle);
      color: var(--ui-action);
    }
    .lib-composer-link {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      padding-bottom: 0.5rem;
    }
    .lib-composer-link input {
      flex: 1 1 14rem;
      min-width: 0;
    }
    .lib-composer-link-error {
      flex-basis: 100%;
      margin: 0;
      font-size: 0.875rem;
      color: var(--color-error);
    }
    .lib-composer-row {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
    }
    .lib-composer-initials {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      background: var(--ui-surface-2);
      color: var(--ui-ink-muted);
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.02em;
    }
    .lib-composer-field {
      flex: 1;
      min-width: 0;
    }
    .lib-composer-editor .ProseMirror,
    .lib-composer-preview-box {
      min-height: 2rem;
      padding: 0.25rem 0;
      font-size: 1rem;
      line-height: 1.5rem;
      color: var(--ui-ink-strong);
    }
    .lib-composer--expanded .lib-composer-editor .ProseMirror,
    .lib-composer--expanded .lib-composer-preview-box {
      min-height: 6rem;
      max-height: 24rem;
      overflow-y: auto;
    }
    .lib-composer-editor .ProseMirror {
      outline: none;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .lib-composer-editor .ProseMirror p {
      margin: 0;
    }
    .lib-composer-editor .ProseMirror ul {
      list-style: disc;
      margin: 0.25rem 0;
      padding-inline-start: 1.5rem;
    }
    .lib-composer-editor .ProseMirror ol {
      list-style: decimal;
      margin: 0.25rem 0;
      padding-inline-start: 1.5rem;
    }
    .lib-composer-editor .ProseMirror a {
      color: var(--color-action);
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: text;
    }
    .lib-composer-editor .ProseMirror p.is-editor-empty::before {
      content: attr(data-placeholder);
      float: left;
      height: 0;
      pointer-events: none;
      color: var(--ui-ink-subtle);
    }
    .lib-composer-muted,
    .lib-composer-note {
      margin: 0.25rem 0 0;
      font-size: 0.75rem;
      line-height: 1rem;
      color: var(--ui-ink-muted);
    }
    .lib-composer-muted {
      font-size: 1rem;
      line-height: 1.5rem;
      color: var(--ui-ink-subtle);
    }
    .lib-composer-over {
      color: var(--color-error);
      font-weight: 600;
    }
    .lib-composer-error {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      margin: 0.5rem 0 0;
      font-size: 0.875rem;
      line-height: 1.25rem;
      color: var(--color-error);
    }
    .lib-composer-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 1rem;
      margin-top: 0.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--ui-line);
    }
    .lib-composer-spacer {
      flex: 1;
    }
    .lib-composer-reach,
    .lib-composer-shortcut {
      font-size: 0.875rem;
      line-height: 1.25rem;
      color: var(--ui-ink-muted);
    }
    .lib-composer-shortcut {
      font-size: 0.75rem;
    }

    /*
     * Reply size: the host is only a padded wrapper (10 / 16 / 16) under a hairline when something sits
     * above it; the pill is the field. The padding lives here, not in the callers' utility classes:
     * unlayered component CSS beats Tailwind's layered utilities, so a caller's p-2 never applied.
     */
    .lib-composer[data-size='reply'] {
      border: 0;
      border-radius: 0;
      background: transparent;
      padding: 0.625rem 1rem 1rem;
      box-shadow: none;
    }
    .lib-composer[data-size='reply']:not(:first-child) {
      border-top: 1px solid var(--ui-line);
    }
    .lib-composer[data-size='reply']:focus-within {
      box-shadow: none;
    }
    .lib-composer-audience {
      margin: 0 0 0.375rem;
      padding-left: 0.25rem;
      font-size: 0.75rem;
      line-height: 1rem;
      color: var(--ui-ink-muted);
    }
    .lib-composer[data-size='reply'] .lib-composer-note {
      padding-left: 0.25rem;
    }
    .lib-composer-reply-tools {
      display: block;
      margin-bottom: 0.375rem;
    }
    .lib-composer[data-size='reply'] .lib-composer-row {
      align-items: flex-end;
      gap: 0.5rem;
    }
    .lib-composer[data-size='reply'] .lib-composer-field {
      min-height: 2.75rem;
      border: 1px solid var(--ui-line-control);
      border-radius: 1.375rem;
      background: var(--ui-surface-1);
      padding: 0 1rem;
      transition: border-color 0.2s var(--ui-ease);
    }
    .lib-composer[data-size='reply'] .lib-composer-field:focus-within {
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-primary) 20%, transparent);
    }
    .lib-composer[data-size='reply'] .lib-composer-editor .ProseMirror {
      min-height: 1.5rem;
      max-height: 9rem;
      overflow-y: auto;
      padding: 0.625rem 0;
      font-size: 0.9375rem;
    }
    .lib-composer[data-size='reply'] .lib-composer-aa,
    .lib-composer[data-size='reply'] .lib-composer-send {
      --size: 2.75rem;
    }
    .lib-composer[data-size='reply'] .lib-composer-aa:not([aria-pressed='true']) {
      background-color: var(--ui-surface-2);
    }
    .lib-composer-aa,
    .lib-composer-send {
      flex: none;
    }
    .lib-composer-aa {
      color: var(--ui-ink-muted);
      font-weight: 600;
    }
    .lib-composer-aa[aria-pressed='true'] {
      background: var(--ui-action-subtle);
      color: var(--ui-action);
    }
  `,
})
export class Composer {
  /** Where it is used: `post` (default) or `reply` (replies, direct messages, the inbox). */
  readonly size = input<ComposerSize>('post');
  /** The stored text (BR .1). Set it to load a draft, `''` to clear. */
  readonly value = model('');
  /** "Pedir confirmación de lectura". */
  readonly confirm = model(false);
  /** Publishing: shows the spinner and blocks a second send. */
  readonly busy = input(false);
  /** Why publishing failed; shown above the footer. The draft is kept. */
  readonly error = input<string | null>(null);
  /** Longest body, counted on the stored text. */
  readonly maxLength = input(10_000);
  /** Suggestions after `#`; without it there is no *Asignación* button and no list. */
  readonly mentions = input<MentionSource | null | undefined>();
  /** At rest, e.g. "Escribe un aviso para 6.° A…". */
  readonly placeholder = input<string>();
  /** The author's initials, shown at rest. */
  readonly initials = input('');
  /** Accessible name of the text box. */
  readonly label = input<string>();
  /** "Llega a 31 estudiantes y 54 acudientes", already worded. */
  readonly reach = input<string | null | undefined>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Reply size: who will see the reply (FR-COM-005.9), shown above the box. */
  readonly audienceNote = input<string | null | undefined>();
  /** Ctrl/⌘ + Enter or *Publicar*. The composer keeps its draft until the parent clears `value`. */
  readonly submitted = output<ComposerSubmit>();

  protected readonly t = inject(UI_TEXT);
  private readonly placeholderText = computed(() => this.placeholder() ?? this.t('composer.placeholder'));
  private readonly labelText = computed(() => this.label() ?? this.t('composer.label'));
  protected readonly mod = modifierKey();
  protected readonly hintId = `lib-composer-hint-${nextId}`;
  protected readonly linkErrorId = `lib-composer-link-error-${nextId}`;
  private readonly listboxId = `lib-composer-list-${nextId++}`;

  protected readonly hasFocus = signal(false);
  /** Reply size: the *Aa* button shows the format toolbar. */
  protected readonly formatOpen = signal(false);
  protected readonly previewing = signal(false);
  protected readonly pressed = signal<FormatState>({});
  /** The editor's text now. */
  private readonly text = signal('');
  protected readonly body = computed(() => this.text().trim());
  protected readonly count = computed(() => this.body().length);
  protected readonly over = computed(() => this.count() > this.maxLength());
  protected readonly showCounter = computed(() => this.count() >= this.maxLength() * 0.9);
  protected readonly canSubmit = computed(() => !!this.body() && !this.over() && !this.busy() && !this.disabled());
  protected readonly expanded = computed(
    () => this.hasFocus() || !!this.body() || this.previewing() || this.linkOpen() || this.busy() || !!this.error(),
  );

  protected readonly hintShown = computed(() =>
    this.size() === 'reply' || (this.expanded() && !this.previewing()),
  );

  protected readonly linkOpen = signal(false);
  protected readonly linkValue = signal('');
  protected readonly linkError = signal(false);
  protected readonly linkHasLink = signal(false);
  private linkRange = { from: 0, to: 0 };

  private readonly editor = signal<Editor | null>(null);
  private readonly editorHost = viewChild.required<ElementRef<HTMLElement>>('editorHost');
  private readonly linkField = viewChild<ElementRef<HTMLInputElement>>('linkField');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly overlay = inject(Overlay);
  private readonly coarsePointer = inject(COMPOSER_COARSE_POINTER);
  /** The text last loaded into or read from the editor, so `value` changes from outside are told apart. */
  private synced = '';

  // `#` suggestions.
  private readonly suggest = signal<{
    rect: () => DOMRect | null;
    pick: (option: MentionOption) => void;
  } | null>(null);
  private readonly active = signal(-1);
  private readonly suggestOpen = computed(() => !!this.suggest() && !!this.mentions());
  private lastQuery: string | null = null;
  private dismissedAt: number | null = null;
  private overlayRef: OverlayRef | null = null;
  private list: ComponentRef<MentionList> | null = null;

  constructor() {
    afterNextRender(() => this.createEditor());
    inject(DestroyRef).onDestroy(() => {
      this.detach();
      this.editor()?.destroy();
    });

    // `value` set from outside (a draft, or '' once the post is saved) is loaded into the editor.
    effect(() => {
      const value = this.value();
      const editor = this.editor();
      if (!editor || value === this.synced) return;
      untracked(() => {
        this.synced = value;
        editor.commands.setContent(messageToDoc(value), { emitUpdate: false });
        this.text.set(serializeDoc(editor.getJSON()));
      });
    });

    effect(() => {
      const editor = this.editor();
      const editable = !this.disabled();
      if (editor && editor.isEditable !== editable) untracked(() => editor.setEditable(editable));
    });

    // The placeholder is read when the editor draws, so ask it to draw again when the text changes.
    effect(() => {
      this.placeholderText();
      const editor = this.editor();
      if (editor) untracked(() => editor.view.dispatch(editor.state.tr));
    });

    // Accessible name, state and the combobox contract of the `#` list (the same as `uiMentionTrigger`).
    effect(() => {
      const editor = this.editor();
      if (!editor) return;
      const open = this.suggestOpen();
      const active = this.active();
      const attrs: Record<string, string | null> = {
        role: open ? 'combobox' : 'textbox',
        'aria-label': this.labelText(),
        'aria-placeholder': this.placeholderText(),
        'aria-autocomplete': this.mentions() ? 'list' : null,
        'aria-haspopup': open ? 'listbox' : null,
        'aria-expanded': open ? 'true' : null,
        'aria-controls': open ? this.listboxId : null,
        'aria-activedescendant': open && active >= 0 ? mentionOptionId(this.listboxId, active) : null,
        'aria-describedby': this.mentions()?.hint && this.hintShown() ? this.hintId : null,
        'aria-disabled': this.disabled() ? 'true' : null,
      };
      const dom = editor.view.dom;
      for (const [name, value] of Object.entries(attrs)) {
        if (value === null) dom.removeAttribute(name);
        else dom.setAttribute(name, value);
      }
    });

    // New results start with no row highlighted.
    effect(() => {
      this.mentions()?.options();
      untracked(() => this.active.set(-1));
    });
    effect(() => {
      const source = this.mentions();
      const open = this.suggestOpen();
      const active = this.active();
      const options = source?.options();
      const loading = source?.loading();
      untracked(() => {
        if (!open || !source) return this.detach();
        const list = this.attach();
        list.setInput('options', options);
        list.setInput('loading', loading);
        list.setInput('emptyText', source.emptyText);
        list.setInput('active', active);
        this.place();
      });
    });

    // Leaving preview with the toolbar gone (e.g. disabled) must not strand the editor hidden.
    effect(() => {
      if (this.disabled()) this.previewing.set(false);
    });
  }

  protected onFocusout(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (!to || !this.host.contains(to)) this.hasFocus.set(false);
  }

  private createEditor(): void {
    const match = (parent: PMNode, start: number, caret: number) => this.findMatch(parent, start, caret);
    const open = (query: string, rect: (() => DOMRect | null) | null | undefined, pick: (option: MentionOption) => void) =>
      this.openSuggestions(query, rect ?? null, pick);
    const close = () => this.closeSuggestions();
    const onKey = (event: KeyboardEvent, from: number) => this.onSuggestKey(event, from);
    const mention = Extension.create({
      name: 'composerMention',
      addProseMirrorPlugins() {
        return [
          Suggestion<MentionOption, MentionOption>({
            editor: this.editor,
            pluginKey: new PluginKey('composerMention'),
            char: '#',
            decorationClass: 'lib-composer-mention',
            findSuggestionMatch: ({ $position }) => match($position.parent, $position.start(), $position.parentOffset),
            command: ({ editor, range, props }) => {
              editor.chain().focus().insertContentAt(range, { type: 'text', text: `${props.insertText} ` }).run();
            },
            render: () => ({
              onStart: (props) => open(props.query, props.clientRect, props.command),
              onUpdate: (props) => open(props.query, props.clientRect, props.command),
              onExit: close,
              onKeyDown: ({ event, range }) => onKey(event, range.from),
            }),
          }),
        ];
      },
    });
    const keys = Extension.create({
      name: 'composerKeys',
      addKeyboardShortcuts: () => ({ 'Mod-k': () => (this.openLink(), true) }),
    });

    const editor = new Editor({
      element: this.editorHost().nativeElement,
      content: messageToDoc(this.value()),
      editable: !this.disabled(),
      extensions: [
        StarterKit.configure({
          blockquote: false,
          code: false,
          codeBlock: false,
          dropcursor: false,
          gapcursor: false,
          hardBreak: false,
          heading: false,
          horizontalRule: false,
          link: false,
          listItem: false,
          listKeymap: false,
          strike: false,
          trailingNode: false,
          underline: false,
          undoRedo: false,
        }),
        ListItem,
        HardBreak,
        UndoRedo,
        Link.configure({
          autolink: true,
          openOnClick: false,
          linkOnPaste: true,
          defaultProtocol: 'https',
          isAllowedUri: (url) => !!url && isSafeUrl(url),
        }),
        Placeholder.configure({ placeholder: ({ editor: e }) => (e.isEmpty ? this.placeholderText() : '') }),
        keys,
        mention,
      ],
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': this.labelText(),
          spellcheck: 'true',
          lang: document.documentElement.lang || 'es',
        },
        handleKeyDown: (_view, event) => this.onKeydown(event),
      },
      onUpdate: ({ editor: e }) => {
        const text = serializeDoc(e.getJSON());
        this.synced = text;
        this.text.set(text);
        this.value.set(text);
      },
      onTransaction: ({ editor: e }) => this.refreshPressed(e),
    });
    this.synced = this.value();
    this.text.set(serializeDoc(editor.getJSON()));
    this.refreshPressed(editor);
    this.editor.set(editor);
  }

  /** Ctrl/⌘ + Enter sends. Reply size: Enter sends on desktop; Shift+Enter splits a list item. */
  private onKeydown(event: KeyboardEvent): boolean {
    if (event.key !== 'Enter' || event.isComposing) return false;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.submit();
      return true;
    }
    if (this.size() !== 'reply') return false;
    if (event.shiftKey) {
      const editor = this.editor();
      if (!editor?.isActive('listItem')) return false;
      event.preventDefault();
      return editor.commands.splitListItem('listItem');
    }
    // An Enter that picks a `#` suggestion is not a send.
    if (this.suggestOpen() && this.active() >= 0) return false;
    if (this.coarsePointer()) return false;
    event.preventDefault();
    this.submit();
    return true;
  }

  private refreshPressed(editor: Editor): void {
    const next: FormatState = {
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      link: editor.isActive('link'),
    };
    const prev = this.pressed();
    if ((Object.keys(next) as FormatAction[]).some((k) => next[k] !== prev[k])) this.pressed.set(next);
  }

  protected apply(action: FormatAction): void {
    const editor = this.editor();
    if (!editor) return;
    const chain = editor.chain().focus();
    switch (action) {
      case 'bold':
        chain.toggleBold().run();
        break;
      case 'italic':
        chain.toggleItalic().run();
        break;
      case 'bulletList':
        chain.toggleBulletList().run();
        break;
      case 'orderedList':
        chain.toggleOrderedList().run();
        break;
      case 'link':
        this.openLink();
        break;
      case 'mention': {
        // A `#` glued to a word is not a mention, so start a new word first.
        const { $from } = editor.state.selection;
        const before = $from.parentOffset > 0 ? $from.parent.textBetween($from.parentOffset - 1, $from.parentOffset, undefined, '\n') : '';
        chain.insertContent(before && !/\s/.test(before) ? ' #' : '#').run();
        break;
      }
    }
  }

  // ── Links ──────────────────────────────────────────────────────────────

  private openLink(): void {
    const editor = this.editor();
    if (!editor || this.disabled() || this.previewing()) return;
    const { from, to } = editor.state.selection;
    this.linkRange = { from, to };
    const current = editor.isActive('link') ? (editor.getAttributes('link')['href'] as string) : '';
    this.linkHasLink.set(!!current);
    this.linkValue.set(current);
    this.linkError.set(false);
    this.linkOpen.set(true);
    afterNextRender(
      () => {
        const field = this.linkField()?.nativeElement;
        field?.focus();
        field?.select();
      },
      { injector: this.injector },
    );
  }

  protected closeLink(refocus: boolean): void {
    this.linkOpen.set(false);
    this.linkError.set(false);
    if (refocus) this.editor()?.chain().focus().setTextSelection(this.linkRange).run();
  }

  protected applyLink(event: Event): void {
    event.preventDefault();
    const editor = this.editor();
    const href = normalizeLink(this.linkValue());
    if (!editor) return;
    if (!href) {
      this.linkError.set(true);
      return;
    }
    const { from, to } = this.linkRange;
    const chain = editor.chain().focus().setTextSelection({ from, to });
    if (from !== to) chain.setLink({ href }).run();
    else if (this.linkHasLink()) chain.extendMarkRange('link').setLink({ href }).run();
    else {
      chain
        .insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
        .unsetMark('link')
        .run();
    }
    this.linkOpen.set(false);
  }

  protected removeLink(): void {
    const editor = this.editor();
    if (!editor) return;
    editor.chain().focus().setTextSelection(this.linkRange).extendMarkRange('link').unsetLink().run();
    this.linkOpen.set(false);
  }

  // ── Publishing ─────────────────────────────────────────────────────────

  protected submit(): void {
    if (!this.canSubmit()) return;
    this.submitted.emit({ body: this.body(), requiresConfirmation: this.confirm() });
  }

  // ── `#` suggestions (ACA-003 FR .8) ─────────────────────────────────────

  /** Where the list is open: the caret is inside a `#word` that Esc has not closed (see `findMention`). */
  private findMatch(parent: PMNode, start: number, caret: number) {
    const found = this.mentions() && parent.isTextblock
      ? findMention(parent.textBetween(0, parent.content.size, undefined, '\n'), caret)
      : null;
    if (!found) {
      this.dismissedAt = null;
      return null;
    }
    if (start + found.start === this.dismissedAt) return null;
    return {
      range: { from: start + found.start, to: start + found.end },
      query: found.query,
      text: `#${found.query}`,
    };
  }

  private openSuggestions(query: string, rect: (() => DOMRect | null) | null, pick: (option: MentionOption) => void): void {
    const source = this.mentions();
    if (!source) return;
    this.suggest.set({ rect: rect ?? (() => null), pick });
    if (query !== this.lastQuery) {
      this.lastQuery = query;
      source.search(query);
    }
    this.place();
  }

  private closeSuggestions(): void {
    this.suggest.set(null);
    if (this.lastQuery !== null) {
      this.lastQuery = null;
      this.mentions()?.search(null);
    }
  }

  private onSuggestKey(event: KeyboardEvent, rangeFrom: number): boolean {
    const source = this.mentions();
    if (!this.suggestOpen() || !source || event.isComposing) return false;
    // Esc: closed until the caret leaves this word. The plugin closes it when this returns false.
    if (event.key === 'Escape') {
      this.dismissedAt = rangeFrom;
      return false;
    }
    const options = source.options();
    // Nothing to move through or pick while loading or empty: the keys keep their usual meaning.
    if (source.loading() || !options.length) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const from = this.active();
      this.active.set(from < 0 ? (step > 0 ? 0 : options.length - 1) : (from + step + options.length) % options.length);
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && this.active() >= 0 && !event.shiftKey) {
      this.pick(options[this.active()]);
      return true;
    }
    return false;
  }

  private pick(option: MentionOption): void {
    this.suggest()?.pick(option);
    this.active.set(-1);
  }

  private attach(): ComponentRef<MentionList> {
    if (this.list && this.overlayRef) return this.list;
    const overlayRef = this.overlay.create({
      positionStrategy: this.overlay
        .position()
        .flexibleConnectedTo({ x: 0, y: 0 })
        .withPositions([
          { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
          { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
        ]),
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      width: Math.min(448, this.host.getBoundingClientRect().width || 448),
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

  /** Puts the list under the caret. */
  private place(): void {
    const rect = this.suggest()?.rect();
    const strategy = this.overlayRef?.getConfig().positionStrategy as FlexibleConnectedPositionStrategy | undefined;
    if (!rect || !strategy) return;
    strategy.setOrigin({ x: rect.left, y: rect.bottom, width: 0, height: rect.height });
    this.overlayRef?.updatePosition();
  }

  private detach(): void {
    this.overlayRef?.dispose();
    this.overlayRef = null;
    this.list = null;
  }
}
