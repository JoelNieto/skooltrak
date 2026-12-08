import { Component, computed, input, linkedSignal } from '@angular/core';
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

/** The hue (0–360) of an `hsl(h, …)` or `#rgb` / `#rrggbb` colour; null when it is neither, or grey. */
function hueOf(color: string | null | undefined): number | null {
  const value = (color ?? '').trim();
  const hsl = /^hsla?\(\s*(-?\d+(?:\.\d+)?)/i.exec(value);
  if (hsl) return ((Number(hsl[1]) % 360) + 360) % 360;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (!hex) return null;
  const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (!delta) return null;
  const sector = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (sector * 60 + 360) % 360;
}

/**
 * COM-006 BR .8: the colour token of a person or school. Their `User.color` is an `hsl(h, s%, l%)`
 * string (a school's `primaryColor`, a hex), not a token, so its hue picks one of the eight in order
 * (same hue, same token); without a usable colour, a stable hash of `seed` (the person's, student's or
 * school's id) does. Components bind the token, never the string.
 */
export function avatarColor(color: string | null | undefined, seed: string): AvatarColor {
  const n = CHILD_COLORS.length;
  const hue = hueOf(color);
  if (hue !== null) return CHILD_COLORS[Math.floor(hue / (360 / n)) % n];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return CHILD_COLORS[hash % n];
}

/** 20 is the corner avatar of a row, 64 the large one of Detalles (COM-006 §7). */
export type AvatarSize = 20 | 32 | 40 | 44 | 48 | 64;
export type AvatarShape = 'circle' | 'square';

/**
 * A person or place as a small picture: a `src` photo, an `icon`, or the initials of `name`, on a
 * course colour (`color`) or a neutral fill. Circle for people, rounded square for crests.
 *
 *   <ui-avatar name="Sofía Herrera" color="teal" [size]="44" />
 *   <ui-avatar name="Colegio San Agustín" shape="square" icon="school" />
 *
 * Decorative: the row or button around it carries the name. Size is in px (20, 32, 40, 44, 48, 64); for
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
    @if (src() && !failed()) {
      <img [src]="src()" alt="" class="size-full object-cover" (error)="failed.set(true)" />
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

  /** A photo that failed to load; a new `src` (a reused row, a refreshed URL) gets another try (COM-006 FR .4). */
  protected readonly failed = linkedSignal<string | undefined, boolean>({ source: this.src, computation: () => false });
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
