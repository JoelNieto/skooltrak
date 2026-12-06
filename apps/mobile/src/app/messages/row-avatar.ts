import { Icon } from '#/ui/icon';
import { Component, computed, input, linkedSignal } from '@angular/core';
import { SchoolCrest } from '../schools/school-crest';
import { RowAvatar as Avatar, RowSchool } from './message-rows';

/**
 * Who a thread is with: a person's initials, or an icon for the school's staff or a channel, with the
 * school's crest pinned to its corner so rows from two schools never look alike (BR-MOB-003.6).
 * Decorative: the names are written next to it.
 */
@Component({
  selector: 'mob-row-avatar',
  imports: [Icon, SchoolCrest],
  host: { 'aria-hidden': 'true', '[class.channel]': "icon() === 'users' || icon() === 'book-open'" },
  template: `
    <span class="face">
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
    @if (school(); as s) {
      <mob-school-crest class="crest" [name]="s.name" [logoUrl]="s.logoUrl" [primaryColor]="s.primaryColor" />
    }
  `,
  styles: `
    :host {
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
      background: var(--ui-surface-2);
      color: var(--ui-ink-strong);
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
  readonly avatar = input.required<Avatar>();
  /** Shown on the corner; leave it out where the school is already obvious. */
  readonly school = input<RowSchool | null>(null);
  /** A person's photo, over their initials; the initials show again when it doesn't load. */
  readonly imageUrl = input<string | null | undefined>(null);

  /** Set when the photo doesn't load; a new photo gets another try. */
  protected readonly failed = linkedSignal<boolean>(() => {
    this.imageUrl();
    return false;
  });
  protected readonly shown = computed(() => (this.icon() || this.failed() ? null : this.imageUrl() || null));

  protected readonly icon = computed(() => {
    const a = this.avatar();
    return 'icon' in a ? a.icon : null;
  });
  protected readonly initials = computed(() => {
    const a = this.avatar();
    return 'initials' in a ? a.initials : '';
  });
}
