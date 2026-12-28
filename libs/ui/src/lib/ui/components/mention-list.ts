import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, output } from '@angular/core';
import { MentionOption } from './mention-option';
import { Skeleton } from './skeleton';
import { UI_TEXT } from '../i18n/ui-i18n';

/**
 * The popover of `uiMentionTrigger`: a listbox of suggestions under a text box. It only draws; the
 * directive owns focus, the active row and the keyboard. Rows are `label` (bold), `description` and
 * `meta`. Loading shows skeleton rows; an empty list shows `emptyText`.
 */
@Component({
  selector: 'ui-mention-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Skeleton],
  // mousedown would blur the text box, and a blur closes the list before the click lands.
  host: { class: 'ui-mention-list', '(mousedown)': '$event.preventDefault()' },
  template: `
    <div class="ui-mention-popup">
      @if (loading()) {
        <div class="ui-mention-loading" role="status" [attr.aria-label]="t('mention.searching')">
          @for (row of rows; track row) {
            <div class="ui-mention-row">
              <span uiSkeleton class="block h-4 w-16"></span>
              <span uiSkeleton class="block h-4 w-40"></span>
            </div>
          }
        </div>
      } @else if (options().length) {
        <ul role="listbox" [id]="listboxId()" [attr.aria-label]="t('mention.suggestions')" class="ui-mention-options">
          @for (option of options(); track option.id; let i = $index) {
            <li
              role="option"
              class="ui-mention-row ui-mention-option"
              [id]="optionId(i)"
              [attr.aria-label]="name(option)"
              [attr.aria-selected]="i === active()"
              [attr.data-active]="i === active()"
              tabindex="-1"
              (click)="picked.emit(option)"
              (keyup.enter)="picked.emit(option)"
            >
              <span class="ui-mention-label">{{ option.label }}</span>
              @if (option.description) {
                <span class="ui-mention-description">{{ option.description }}</span>
              }
              @if (option.meta) {
                <span class="ui-mention-meta">{{ option.meta }}</span>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="ui-mention-empty" role="status">{{ emptyText() ?? t('common.noResults') }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .ui-mention-popup {
      box-sizing: border-box;
      width: 100%;
      max-height: 18rem;
      overflow: auto;
      padding: 0.25rem;
      border: 1px solid var(--ui-line);
      border-radius: var(--radius-field);
      background: var(--ui-surface-1);
      box-shadow: var(--ui-shadow-float);
      font-size: 0.875rem;
      line-height: 1.25rem;
    }
    .ui-mention-options {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .ui-mention-row {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 0.125rem 0.5rem;
      padding: 0.5rem 0.625rem;
      border-radius: 0.5rem;
    }
    .ui-mention-option {
      color: var(--ui-ink);
      cursor: pointer;
      &:hover,
      &[data-active='true'] {
        background: var(--ui-surface-2);
      }
    }
    .ui-mention-label {
      font-weight: 600;
      color: var(--ui-ink-strong);
    }
    .ui-mention-description {
      flex: 1;
      min-width: 0;
    }
    .ui-mention-meta {
      width: 100%;
      font-size: 0.75rem;
      color: var(--ui-ink-muted);
    }
    .ui-mention-empty {
      margin: 0;
      padding: 0.5rem 0.625rem;
      color: var(--ui-ink-muted);
    }
  `,
})
export class MentionList {
  readonly options = input<readonly MentionOption[]>([]);
  readonly loading = input(false);
  readonly emptyText = input<string>();
  protected readonly t = inject(UI_TEXT);
  /** Index of the highlighted row, -1 for none. */
  readonly active = input(-1);
  readonly listboxId = input.required<string>();
  readonly picked = output<MentionOption>();

  protected readonly rows = [1, 2, 3];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    effect(() => {
      const index = this.active();
      this.options();
      if (index >= 0) this.host.nativeElement.querySelector(`[id="${this.optionId(index)}"]`)?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  /** What a screen reader says for a row: its parts, in order. */
  protected name(option: MentionOption): string {
    return [option.label, option.description, option.meta].filter(Boolean).join(', ');
  }

  /** DOM id of a row: what the text box's `aria-activedescendant` points to. */
  optionId(index: number): string {
    return mentionOptionId(this.listboxId(), index);
  }
}

export function mentionOptionId(listboxId: string, index: number): string {
  return `${listboxId}-option-${index}`;
}
