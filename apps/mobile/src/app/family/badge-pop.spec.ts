import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NotificationCount } from '../core/notification-count';
import { ScreenRefresh } from '../core/screen-refresh';
import { Unread } from '../core/unread';
import { BadgePop, BadgePulse } from './badge-pop';

/** MOB-001-S10: what changes on a screen settles in. */
describe('BadgePulse (FR-MOB-001.19)', () => {
  const total = signal(0);
  const totalKnown = signal(false);
  const unread = signal(0);
  const unreadKnown = signal(false);

  function build() {
    TestBed.configureTestingModule({
      providers: [
        { provide: Unread, useValue: { total, known: totalKnown } },
        { provide: NotificationCount, useValue: { unread, known: unreadKnown } },
      ],
    });
    return TestBed.inject(BadgePulse);
  }

  beforeEach(() => {
    total.set(0);
    totalKnown.set(false);
    unread.set(0);
    unreadKnown.set(false);
  });

  it('@FR-MOB-001.19 pops when a count goes up, not for the first count loaded or a decrease', () => {
    const pulse = build();
    TestBed.tick();
    // The first count loaded: no pop.
    total.set(2);
    totalKnown.set(true);
    TestBed.tick();
    expect(pulse.at().messages).toBe(0);
    // Up: pop.
    total.set(3);
    TestBed.tick();
    const first = pulse.at().messages;
    expect(first).toBeGreaterThan(0);
    // Down: no new pop.
    total.set(1);
    TestBed.tick();
    expect(pulse.at().messages).toBe(first);
    // The other badge is untouched.
    expect(pulse.at().notifications).toBe(0);
  });
});

@Component({
  imports: [BadgePop],
  template: `<span [mobBadgePop]="'notifications'">3</span>`,
})
class Host {}

describe('BadgePop (FR-MOB-001.19)', () => {
  function render(pulse: { at: ReturnType<typeof signal<Record<string, number>>> }) {
    TestBed.configureTestingModule({ providers: [{ provide: BadgePulse, useValue: pulse }] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, badge: fixture.nativeElement.querySelector('span') as HTMLElement };
  }

  it('@FR-MOB-001.19 pops when its count goes up while it is on screen', () => {
    const at = signal<Record<string, number>>({ messages: 0, notifications: 0 });
    const { fixture, badge } = render({ at });
    expect(badge.classList.contains('badge-pop')).toBe(false);
    at.set({ messages: 0, notifications: Date.now() });
    fixture.detectChanges();
    expect(badge.classList.contains('badge-pop')).toBe(true);
  });

  it('pops when it appears because the count just went up, not for an old rise', () => {
    const fresh = render({ at: signal({ messages: 0, notifications: Date.now() }) });
    expect(fresh.badge.classList.contains('badge-pop')).toBe(true);
    TestBed.resetTestingModule();
    const old = render({ at: signal({ messages: 0, notifications: Date.now() - 5_000 }) });
    expect(old.badge.classList.contains('badge-pop')).toBe(false);
  });
});

describe('ScreenRefresh.refreshing (FR-MOB-001.19)', () => {
  it('@FR-MOB-001.19 is on while a refresh runs, so the frame dims the screen', async () => {
    const refresh = TestBed.inject(ScreenRefresh);
    let done!: () => void;
    refresh.register(() => new Promise<void>((resolve) => (done = resolve)));
    const running = refresh.refresh();
    expect(refresh.refreshing()).toBe(true);
    done();
    await running;
    expect(refresh.refreshing()).toBe(false);
  });
});
