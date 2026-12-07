import { Component, computed, input } from '@angular/core';
import { UiIconName } from '../icons/icons';
import { Icon } from './icon';

/** The course colour tokens, in the order children take them (DSG-001-S03; the switcher reuses it). */
export const CHILD_COLORS = ['indigo', 'teal', 'rose', 'violet', 'amber', 'green', 'fuchsia', 'slate'] as const;
export type AvatarColor = (typeof CHILD_COLORS)[number];

/** First letter of the first name plus first letter of the last word: "Ana E2E" is "AE". */
export function childInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return (first + last).toLocaleUpperCase();
}

/** The colour token of a child by their place in the family; it wraps after the eighth. */
export function childColor(colorIndex: number): AvatarColor {
  const n = CHILD_COLORS.length;
  return CHILD_COLORS[((Math.trunc(colorIndex) % n) + n) % n];
}

export type AvatarSize = 32 | 40 | 44 | 48;
export type AvatarShape = 'circle' | 'square';

/**
 * A person or place as a small picture: a `src` photo, an `icon`, or the initials of `name`, on a
 * course colour (`color`) or a neutral fill. Circle for people, rounded square for crests.
 *
 *   <ui-avatar name="Sofía Herrera" color="teal" [size]="44" />
 *   <ui-avatar name="Colegio San Agustín" shape="square" icon="school" />
 *
 * Decorative: the row or button around it carries the name. Size is in px (32, 40, 44, 48); for
 * another size set `--ui-avatar-size` on the host.
 */
@Component({
  selector: 'ui-avatar',
  imports: [Icon],
  host: {
    class: 'ui-avatar',
    'aria-hidden': 'true',
    '[class.ui-avatar--square]': "shape() === 'square'",
    '[style.--ui-avatar-px]': 'size() + "px"',
    '[style.background-color]': 'background()',
    '[style.color]': 'foreground()',
  },
  template: `
    @if (src() && !failed) {
      <img [src]="src()" alt="" class="size-full object-cover" (error)="failed = true" />
    } @else if (icon()) {
      <ui-icon [name]="icon()!" />
    } @else {
      {{ initials() }}
    }
  `,
  styles: `
    :host {
      flex: none;
      display: inline-grid;
      place-items: center;
      overflow: hidden;
      width: var(--ui-avatar-size, var(--ui-avatar-px));
      height: var(--ui-avatar-size, var(--ui-avatar-px));
      border-radius: 50%;
      font-size: calc(var(--ui-avatar-size, var(--ui-avatar-px)) * 0.4);
      font-weight: 600;
      line-height: 1;
      letter-spacing: 0.02em;
    }
    :host(.ui-avatar--square) {
      border-radius: 25%;
    }
    :host ui-icon {
      font-size: 1.2em;
    }
  `,
})
export class Avatar {
  /** Source of the initials; also what a photo is of. */
  readonly name = input('');
  /** A photo. If it fails to load, the avatar falls back to the icon or the initials. */
  readonly src = input<string>();
  /** An icon instead of initials (a school crest, say). */
  readonly icon = input<UiIconName>();
  /** A course colour token; without one the avatar is neutral. */
  readonly color = input<AvatarColor>();
  readonly size = input<AvatarSize>(40);
  readonly shape = input<AvatarShape>('circle');

  protected failed = false;
  protected readonly initials = computed(() => childInitials(this.name()));
  protected readonly background = computed(() => {
    const color = this.color();
    return color ? `var(--color-course-${color})` : 'var(--ui-surface-2)';
  });
  protected readonly foreground = computed(() => {
    const color = this.color();
    return color ? `var(--color-course-${color}-content)` : 'var(--ui-ink-muted)';
  });
}
