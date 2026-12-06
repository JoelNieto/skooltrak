import { Component, input } from '@angular/core';

/** Tones of a status; the same as `BadgeTone` minus `new` (the brand's "look here" signal). */
export type StatusTone = 'neutral' | 'action' | 'info' | 'success' | 'warning' | 'danger';

/**
 * A status as a quiet dot plus a word: an 8px dot in the tone's colour, then the label in normal
 * ink, with no fill or border. Use it for states inside tables; use `uiBadge` for pills elsewhere
 * (cards, headers, lists, counts). The dot is `aria-hidden`, so the accessible text is the label.
 *
 *   <span uiStatus tone="success">Entregado</span>
 *   <span uiStatus [tone]="statusTone(charge.status)">{{ charge.status }}</span>
 *
 * Map data to tones in TypeScript and bind `[tone]`, as with `uiBadge`.
 */
@Component({
  // Attribute selector on purpose: it decorates a native span/td content.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: '[uiStatus]',
  host: {
    class: 'ui-status',
    '[class.ui-status-action]': "tone() === 'action'",
    '[class.ui-status-info]': "tone() === 'info'",
    '[class.ui-status-success]': "tone() === 'success'",
    '[class.ui-status-warning]': "tone() === 'warning'",
    '[class.ui-status-danger]': "tone() === 'danger'",
  },
  template: `<span class="ui-status-dot" aria-hidden="true"></span><ng-content />`,
})
export class UiStatus {
  readonly tone = input<StatusTone>('neutral');
}
