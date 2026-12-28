import { ChangeDetectionStrategy, Component, input, inject } from '@angular/core';
import { Badge } from './badge';
import { UI_TEXT } from '../i18n/ui-i18n';

/**
 * One row of a people list (COM-006 §7): an avatar, a name with an optional accessory, a subtitle,
 * a detail line, the last message's preview, its time and an unread count (or *Por responder*). The row is the caller's
 * own `<a>` or `<button>`, so `routerLink`, focus and the accessible name (the text of the row, in
 * reading order) stay native:
 *
 *   <a uiPersonRow [routerLink]="['/communication/direct', c.id]" [selected]="c.id === id()"
 *      [name]="c.counterpart.name" [subtitle]="c.subject" [detail]="'Sobre ' + c.student.name"
 *      [preview]="c.lastMessagePreview" [time]="rowTime(c.lastMessageAt)" [unread]="c.unread">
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
 * action tint; the unread count is the only solid accent on the row. Layout (COM-006 design): the
 * name and the time share the first line, the preview and the unread count (or *Por responder*) the
 * last; nothing wraps or overflows, the texts are cut with an ellipsis and the time never shrinks.
 */
@Component({
  // Attribute selector on purpose: the host must stay the caller's real link or button.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'a[uiPersonRow], button[uiPersonRow]',
  imports: [Badge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'ui-person-row flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action',
    '[class.bg-action-subtle]': 'selected()',
    '[attr.aria-current]': "selected() ? 'page' : null",
  },
  template: `
    <ng-content select="ui-avatar, ui-avatar-stack" />
    <span class="flex min-w-0 flex-1 flex-col gap-px">
      <span class="flex items-baseline gap-2">
        <span class="flex min-w-0 flex-1 items-center gap-1 text-sm text-ink-strong" [class.font-semibold]="unread() > 0" [class.font-medium]="unread() === 0">
          <ng-content select="[slot=accessory]" />
          <span class="truncate">{{ name() }}</span>
        </span>
        @if (time()) {
          <span class="shrink-0 whitespace-nowrap text-xs text-ink-muted">{{ time() }}</span>
        }
      </span>
      @if (subtitle()) {
        <span class="block truncate text-xs text-ink-strong">{{ subtitle() }}</span>
      }
      <ng-content select="[slot=status]" />
      @if (detail()) {
        <span class="block truncate text-xs text-ink-muted">{{ detail() }}</span>
      }
      @if (preview() || unread() > 0 || awaiting()) {
        <span class="flex items-center gap-2">
          <span class="min-w-0 flex-1 truncate text-[13px]" [class.text-ink-muted]="unread() === 0" [class.text-ink-strong]="unread() > 0" [class.font-medium]="unread() > 0">{{ preview() }}</span>
          @if (unread() > 0) {
            <span uiBadge tone="new" size="sm" class="shrink-0">{{ unread() }}<span class="sr-only"> {{ t('message.unread') }}</span></span>
          } @else if (awaiting()) {
            <span class="shrink-0 whitespace-nowrap text-xs font-semibold text-new-text">{{ t('message.awaiting') }}</span>
          }
        </span>
      }
    </span>
  `,
})
export class PersonRow {
  /** Who the row is about: the counterpart's name. */
  protected readonly t = inject(UI_TEXT);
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
  /** The last message came from the other side and awaits an answer: shows *Por responder* when nothing is unread. */
  readonly awaiting = input(false);
  /** The open row. */
  readonly selected = input(false);
}
