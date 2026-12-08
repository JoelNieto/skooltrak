import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ChannelScopeKey, CourseColorKey, DEFAULT_SUBJECT_ICON } from '@/shared';
import { UI_ICONS, UiIconName } from '../icons/icons';
import { courseColorVar } from './course-cover';
import { Icon } from './icon';

/**
 * The letters a channel tile shows for a target: "6.° A" → "6A", "Matemáticas 7" → "M7",
 * "Escuela Primaria" → "EP". One word gives its first two letters ("Jardín" → "JA").
 */
export function channelInitials(name: string | null | undefined): string {
  const words = (name ?? '').split(/\s+/).filter(Boolean);
  const first = (word: string) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? '';
  if (words.length > 1) return (first(words[0]) + first(words[1])).toUpperCase();
  const letters = [...(words[0] ?? '')].filter((ch) => /[\p{L}\p{N}]/u.test(ch));
  return letters.slice(0, 2).join('').toUpperCase();
}

/** The `--color-course-*` token a level without a course uses (COM-005 BR .7); `null`: the brand colour. */
const LEVEL_COLOR: Partial<Record<ChannelScopeKey, CourseColorKey>> = {
  CLASS_GROUP: 'TEAL',
  STUDY_PLAN: 'VIOLET',
};

/**
 * A channel's level tile (COM-005 BR .7): a rounded square, 44 px (36 px `compact`, for dense lists).
 * `COURSE` and `ASSIGNMENT` channels draw their course's colour and icon; the other levels use a fixed
 * token and the target's initials: `CLASS_GROUP` teal, `STUDY_PLAN` violet, `SCHOOL` and `ORGANIZATION`
 * the brand colour. Colours come from the `--color-course-*` and primary tokens, never raw values.
 *
 *   <ui-channel-tile scope="CLASS_GROUP" targetName="6.° A" />
 *   <ui-channel-tile scope="COURSE" courseColor="INDIGO" courseIcon="sigma" />
 *   <ui-channel-tile scope="SCHOOL" targetName="Colegio Central" [compact]="true" />
 *
 * The tile is decorative: the channel's name and level next to it say what it is.
 */
@Component({
  selector: 'ui-channel-tile',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ui-channel-tile inline-flex shrink-0 select-none items-center justify-center rounded-xl',
    '[class.size-11]': '!compact()',
    '[class.size-9]': 'compact()',
    '[style.background-color]': 'background()',
    '[style.color]': 'foreground()',
    '[attr.data-scope]': 'scope()',
    'aria-hidden': 'true',
  },
  template: `
    @if (iconName(); as icon) {
      <ui-icon [name]="icon" [class]="compact() ? 'text-lg' : 'text-xl'" />
    } @else {
      <span class="font-display font-bold leading-none" [class.text-sm]="!compact()" [class.text-xs]="compact()">{{ initials() }}</span>
    }
  `,
})
export class ChannelTile {
  readonly scope = input.required<ChannelScopeKey>();
  /** The target's name, for the initials ("6.° A"). Unused by `COURSE` and `ASSIGNMENT` tiles. */
  readonly targetName = input<string | null | undefined>(null);
  /** `COURSE` and `ASSIGNMENT`: the course's colour tag. */
  readonly courseColor = input<CourseColorKey | string | null | undefined>(null);
  /** `COURSE` and `ASSIGNMENT`: the course's icon (SUBJECT_ICONS); unknown or empty shows "book-open". */
  readonly courseIcon = input<string | null | undefined>(null);
  /** 36 px instead of 44, for dense lists. */
  readonly compact = input(false);

  private readonly byCourse = computed(() => this.scope() === 'COURSE' || this.scope() === 'ASSIGNMENT');
  private readonly levelColor = computed(() => (this.byCourse() ? (this.courseColor() ?? 'SLATE') : (LEVEL_COLOR[this.scope()] ?? null)));

  protected readonly initials = computed(() => channelInitials(this.targetName()));
  protected readonly iconName = computed<UiIconName | null>(() => {
    if (!this.byCourse()) return null;
    const icon = this.courseIcon();
    return icon && icon in UI_ICONS ? (icon as UiIconName) : (DEFAULT_SUBJECT_ICON as UiIconName);
  });
  protected readonly background = computed(() => {
    const color = this.levelColor();
    return color ? courseColorVar(color) : 'var(--color-primary)';
  });
  protected readonly foreground = computed(() => {
    const color = this.levelColor();
    return color ? `var(--color-course-${String(color).toLowerCase()}-content)` : 'var(--color-primary-content)';
  });
}
