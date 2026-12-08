import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Badge } from './badge';

/**
 * One row of a people list (COM-006 §7): an avatar, a name with an optional accessory, a subtitle,
 * a detail line, the last message's preview, its time and an unread count. The row is the caller's
 * own `<a>` or `<button>`, so `routerLink`, focus and the accessible name (the text of the row, in
 * reading order) stay native:
 *
 *   <a uiPersonRow [routerLink]="['/communication/direct', c.id]" [selected]="c.id === id()"
 *      [name]="c.counterpart.name" [subtitle]="c.subject" [detail]="'Sobre ' + c.student.name"
 *      [preview]="c.lastMessagePreview" [time]="c.lastMessageAt | date: 'short'" [unread]="c.unread">
 *     <ui-avatar-stack>
 *       <ui-avatar [name]="c.counterpart.name" [size]="40" />
 *       <ui-avatar corner [name]="c.student.name" [size]="20" />
 *     </ui-avatar-stack>
 *     <ui-icon slot="accessory" name="school" />
 *     <span slot="status" uiBadge size="sm">En curso</span>
 *   </a>
 *
 * Project a `ui-avatar` or `ui-avatar-stack` for the picture, `[slot=accessory]` for something
 * before the name (a school icon) and `[slot=status]` for a badge under the subtitle. Every text
 * line is ellipsised on one line. `selected` marks the open row with `aria-current="page"` and the
 * action tint; the unread count is the only solid accent on the row.
 */
@Component({
  // Attribute selector on purpose: the host must stay the caller's real link or button.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'a[uiPersonRow], button[uiPersonRow]',
  imports: [Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'ui-person-row flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action',
    '[class.bg-action-subtle]': 'selected()',
    '[attr.aria-current]': "selected() ? 'page' : null",
  },
  template: `
    <ng-content select="ui-avatar, ui-avatar-stack" />
    <span class="min-w-0 flex-1">
      <span class="flex items-center gap-1 font-medium text-ink-strong">
        <ng-content select="[slot=accessory]" />
        <span class="truncate">{{ name() }}</span>
      </span>
      @if (subtitle()) {
        <span class="block truncate text-xs text-ink-strong">{{ subtitle() }}</span>
      }
      <ng-content select="[slot=status]" />
      @if (detail()) {
        <span class="block truncate text-xs text-ink-muted">{{ detail() }}</span>
      }
      @if (preview()) {
        <span class="block truncate text-xs text-ink-muted">{{ preview() }}</span>
      }
    </span>
    <span class="flex shrink-0 flex-col items-end gap-1">
      @if (time()) {
        <span class="text-[11px] text-ink-muted">{{ time() }}</span>
      }
      @if (unread() > 0) {
        <span uiBadge tone="new" size="sm">{{ unread() }}<span class="sr-only"> sin leer</span></span>
      }
    </span>
  `,
})
export class PersonRow {
  /** Who the row is about: the counterpart's name. */
  readonly name = input.required<string>();
  /** A line under the name (a subject). */
  readonly subtitle = input<string | null | undefined>();
  /** A quieter line (the student the conversation is about). */
  readonly detail = input<string | null | undefined>();
  /** The last message, cut to one line. */
  readonly preview = input<string | null | undefined>();
  /** The last message's time, already formatted. */
  readonly time = input<string | null | undefined>();
  /** Unread messages; the count shows only above zero. */
  readonly unread = input(0);
  /** The open row. */
  readonly selected = input(false);
}
