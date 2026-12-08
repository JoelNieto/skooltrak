import { Icon } from '#/ui/icon';
import { Avatar, avatarColor } from '@/ui';
import { Component, computed, input, linkedSignal } from '@angular/core';
import { SchoolCrest } from '../schools/school-crest';
import { RowAvatar as Face, RowSchool, RowStudent } from './message-rows';

/**
 * Who a thread is with: a person's photo or initials (on their colour, COM-006 BR .8), the school's
 * crest (the inbox), or an icon for a channel. A corner carries the student the thread is about
 * (22 px, COM-006 FR .2) or, without one, the school's crest so rows from two schools never look alike
 * (BR-MOB-003.6). Decorative: the names are written next to it.
 */
@Component({
  selector: 'mob-row-avatar',
  imports: [Avatar, Icon, SchoolCrest],
  host: { 'aria-hidden': 'true', '[class.channel]': "icon() === 'users' || icon() === 'book-open'" },
  template: `
    @if (crest(); as c) {
      <mob-school-crest class="main-crest" [name]="c.name" [logoUrl]="c.logoUrl" [primaryColor]="c.primaryColor" />
    } @else {
      <span class="face" [style.--face-bg]="fill()" [style.--face-ink]="ink()">
        @if (icon(); as name) {
          <ui-icon [name]="name" />
        } @else {
          <!-- The initials stay in the DOM under the photo (visually hidden) and show when it fails. -->
          <span [class.hidden]="shown()">{{ initials() }}</span>
        }
        @if (shown(); as src) {
          <img class="photo" [src]="src" alt="" (error)="failed.set(true)" />
        }
      </span>
    }
    @if (student(); as k) {
      <ui-avatar class="corner" [name]="k.name" [src]="k.imageUrl ?? undefined" [color]="studentColor()" [size]="20" />
    } @else if (!crest() && school(); as s) {
      <mob-school-crest class="crest" [name]="s.name" [logoUrl]="s.logoUrl" [primaryColor]="s.primaryColor" />
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      flex: none;
      width: var(--avatar-size, 2.5rem);
      height: var(--avatar-size, 2.5rem);
    }
    .face {
      position: relative;
      overflow: hidden;
      width: 100%;
      height: 100%;
      display: grid;
      place-items: center;
      border-radius: 9999px;
      /* The person's colour token when there is one (COM-006 BR .8), else neutral. */
      background: var(--face-bg, var(--ui-surface-2));
      color: var(--face-ink, var(--ui-ink-strong));
      font-weight: 600;
      font-size: calc(var(--avatar-size, 2.5rem) * 0.35);
    }
    :host(.channel) .face {
      background: var(--ui-action-subtle);
      color: var(--ui-action);
    }
    .face ui-icon {
      font-size: calc(var(--avatar-size, 2.5rem) * 0.48);
    }
    .photo {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border-radius: 9999px;
      object-fit: cover;
    }
    .hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .main-crest {
      --crest-size: var(--avatar-size, 2.5rem);
      font-size: calc(var(--avatar-size, 2.5rem) * 0.35);
    }
    /* A 22 px circle (COM-006 §7: the phone's corner), by the avatar's own size variable. */
    .corner {
      --ui-avatar-size: 1.375rem;
      position: absolute;
      right: -0.25rem;
      bottom: -0.25rem;
      box-shadow: 0 0 0 2px var(--ui-surface-1);
    }
    .crest {
      --crest-size: 1rem;
      position: absolute;
      right: -0.3125rem;
      bottom: -0.3125rem;
      border-radius: 0.25rem;
      font-size: 0.375rem;
      box-shadow: 0 0 0 2px var(--ui-surface-1);
    }
  `,
})
export class RowAvatar {
  readonly avatar = input.required<Face>();
  /** Shown on the corner; leave it out where the school is already obvious. */
  readonly school = input<RowSchool | null>(null);
  /** The student the thread is about, on the corner in place of the school's crest (COM-006 FR .2). */
  readonly student = input<RowStudent | null>(null);
  /** A person's photo, over their initials; the initials show again when it doesn't load. */
  readonly imageUrl = input<string | null | undefined>(null);

  /** Set when the photo doesn't load; a new photo gets another try. */
  protected readonly failed = linkedSignal<boolean>(() => {
    this.imageUrl();
    return false;
  });
  protected readonly shown = computed(() => (this.icon() || this.failed() ? null : this.imageUrl() || null));

  protected readonly crest = computed(() => {
    const a = this.avatar();
    return 'crest' in a ? a.crest : null;
  });
  /** BR .8: initials sit on the person's colour token (never a raw colour); channels and tiles stay neutral. */
  private readonly token = computed(() => {
    const a = this.avatar();
    return 'initials' in a && (a.id || a.color) ? avatarColor(a.color, a.id ?? a.initials) : null;
  });
  protected readonly fill = computed(() => (this.token() ? `var(--color-course-${this.token()})` : null));
  protected readonly ink = computed(() => (this.token() ? `var(--color-course-${this.token()}-content)` : null));
  protected readonly studentColor = computed(() => {
    const k = this.student();
    return k ? avatarColor(k.color, k.id) : undefined;
  });

  protected readonly icon = computed(() => {
    const a = this.avatar();
    return 'icon' in a ? a.icon : null;
  });
  protected readonly initials = computed(() => {
    const a = this.avatar();
    return 'initials' in a ? a.initials : '';
  });
}
