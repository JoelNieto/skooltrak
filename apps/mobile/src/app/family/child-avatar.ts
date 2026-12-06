import { Component, computed, input } from '@angular/core';

/** The course colour tokens, in the order children take them (DSG-001-S03; the S04 switcher reuses it). */
export const CHILD_COLORS = ['indigo', 'teal', 'rose', 'violet', 'amber', 'green', 'fuchsia', 'slate'] as const;

/** First letter of the first name plus first letter of the last word: "Ana E2E" is "AE". */
export function childInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return (first + last).toLocaleUpperCase();
}

/** The colour token of a child by their place in the family; it wraps after the eighth. */
export function childColor(colorIndex: number): (typeof CHILD_COLORS)[number] {
  const n = CHILD_COLORS.length;
  return CHILD_COLORS[((Math.trunc(colorIndex) % n) + n) % n];
}

/**
 * A child's initials on a colour tied to their order in the family. Decorative: the row or button
 * around it carries the child's name.
 */
@Component({
  selector: 'mob-child-avatar',
  host: {
    'aria-hidden': 'true',
    'data-testid': 'child-avatar',
    '[style.--avatar-size]': 'size()',
    '[style.background-color]': 'background()',
    '[style.color]': 'foreground()',
  },
  template: `{{ initials() }}`,
  styles: `
    :host {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: calc(var(--avatar-size) * 1rem);
      height: calc(var(--avatar-size) * 1rem);
      border-radius: 50%;
      font-size: calc(var(--avatar-size) * 0.4rem);
      font-weight: 600;
      line-height: 1;
      letter-spacing: 0.02em;
    }
  `,
})
export class ChildAvatar {
  readonly name = input.required<string>();
  readonly colorIndex = input.required<number>();
  /** In rem; 1.75 is 28 pt. */
  readonly size = input(1.75);

  protected readonly initials = computed(() => childInitials(this.name()));
  protected readonly background = computed(() => `var(--color-course-${childColor(this.colorIndex())})`);
  protected readonly foreground = computed(() => `var(--color-course-${childColor(this.colorIndex())}-content)`);
}
