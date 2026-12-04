import { Directive, effect, ElementRef, inject, Injectable, input, signal, untracked } from '@angular/core';
import { NotificationCount } from '../core/notification-count';
import { Unread } from '../core/unread';

export type BadgeKey = 'messages' | 'notifications';

/** How long after a count went up a badge that just appeared still pops (it appeared because of it). */
const FRESH_MS = 600;

/**
 * FR-MOB-001.19: when the Mensajes total or the notifications count **goes up**. The first value
 * loaded doesn't count (a screen showing a count for the first time doesn't pop), nor does a
 * decrease.
 */
@Injectable({ providedIn: 'root' })
export class BadgePulse {
  readonly #at = signal<Record<BadgeKey, number>>({ messages: 0, notifications: 0 });
  readonly at = this.#at.asReadonly();

  constructor() {
    const unread = inject(Unread);
    const notifications = inject(NotificationCount);
    this.#watch('messages', () => (unread.known() ? unread.total() : null));
    this.#watch('notifications', () => (notifications.known() ? notifications.unread() : null));
  }

  /** Records a rise now (also for tests). */
  pulse(key: BadgeKey, now = Date.now()): void {
    this.#at.update((at) => ({ ...at, [key]: now }));
  }

  #watch(key: BadgeKey, read: () => number | null): void {
    let previous: number | null = null;
    effect(() => {
      const value = read();
      untracked(() => {
        if (value !== null && previous !== null && value > previous) this.pulse(key);
        previous = value;
      });
    });
  }
}

/**
 * Pops a badge once when its count goes up (`<span [mobBadgePop]="'messages'">`). A badge that
 * appears because the count went up from 0 pops too.
 */
@Directive({ selector: '[mobBadgePop]' })
export class BadgePop {
  readonly mobBadgePop = input.required<BadgeKey>();
  readonly #el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const pulse = inject(BadgePulse);
    const created = Date.now();
    let first = true;
    effect(() => {
      const at = pulse.at()[this.mobBadgePop()];
      const isFirst = first;
      first = false;
      if (!at) return;
      if (isFirst ? created - at < FRESH_MS : true) untracked(() => this.#pop());
    });
  }

  #pop(): void {
    const el = this.#el;
    el.classList.remove('badge-pop');
    void el.offsetWidth; // restart the animation
    el.classList.add('badge-pop');
    el.addEventListener('animationend', () => el.classList.remove('badge-pop'), { once: true });
  }
}
