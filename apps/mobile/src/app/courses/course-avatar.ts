import { courseColorVar } from '#/ui/course-cover';
import { Icon } from '#/ui/icon';
import { UI_ICONS, UiIconName } from '#/ui/icons';
import { DEFAULT_SUBJECT_ICON, isCourseColor } from '@/shared';
import { Component, computed, input } from '@angular/core';

/**
 * A course's avatar in Cursos: its color tag with its icon (ACA-001 FR .1, .3), as the web's course
 * covers. Decorative: the course name beside it says which course it is.
 */
@Component({
  selector: 'mob-course-avatar',
  imports: [Icon],
  host: {
    'aria-hidden': 'true',
    '[class.lg]': "size() === 'lg'",
    '[style.background-color]': 'background()',
    '[style.color]': 'foreground()',
    '[attr.data-color]': 'colorKey()',
    '[attr.data-icon]': 'iconName()',
  },
  template: `<ui-icon [name]="iconName()" [class.text-xl]="size() === 'md'" [class.text-2xl]="size() === 'lg'" />`,
  styles: `
    :host {
      flex: none;
      width: 2.75rem;
      height: 2.75rem;
      display: grid;
      place-items: center;
      border-radius: 0.75rem;
    }
    :host(.lg) {
      width: 3.25rem;
      height: 3.25rem;
    }
  `,
})
export class CourseAvatar {
  /** The course's color tag (the API resolves a missing one); unknown shows slate. */
  readonly color = input<string | null | undefined>(null);
  /** The course's icon; unknown shows "book-open". */
  readonly icon = input<string | null | undefined>(null);
  readonly size = input<'md' | 'lg'>('md');

  protected readonly colorKey = computed(() => {
    const color = this.color();
    return isCourseColor(color) ? color : 'SLATE';
  });
  protected readonly background = computed(() => courseColorVar(this.colorKey()));
  protected readonly foreground = computed(() => `var(--color-course-${this.colorKey().toLowerCase()}-content)`);
  protected readonly iconName = computed<UiIconName>(() => {
    const icon = this.icon();
    return icon && icon in UI_ICONS ? (icon as UiIconName) : (DEFAULT_SUBJECT_ICON as UiIconName);
  });
}
