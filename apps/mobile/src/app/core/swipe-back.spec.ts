import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MoreMenu } from './more-menu';
import { SwipeBack, swipeBackEnabled } from './swipe-back';

@Component({ template: '' })
class Blank {}

/** MOB-001-S07: iOS's swipe back. */
describe('swipeBackEnabled (BR-MOB-001.11)', () => {
  it('@FR-MOB-001.16 is on for deeper screens', () => {
    expect(swipeBackEnabled('/courses/ana/c-math')).toBe(true);
    expect(swipeBackEnabled('/courses/ana/c-math/assignments/a-1')).toBe(true);
    expect(swipeBackEnabled('/messages/direct/d-1')).toBe(true);
    expect(swipeBackEnabled('/tareas?child=ana')).toBe(true);
    expect(swipeBackEnabled('/schedule')).toBe(true);
    expect(swipeBackEnabled('/notifications')).toBe(true);
  });

  it('@BR-MOB-001.11 is off on Inicio, the tabs’ main screens, sign-in and the school picker', () => {
    for (const url of ['/home', '/home?child=ana', '/courses', '/messages', '/account', '/sign-in', '/schools', '/web-only', '/']) {
      expect(swipeBackEnabled(url)).toBe(false);
    }
  });
});

describe('SwipeBack (FR-MOB-001.16)', () => {
  async function build(platform: string, setEnabled = vi.fn(async () => undefined)) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'home', component: Blank },
          { path: 'courses', component: Blank },
          { path: 'courses/:s/:c', component: Blank },
          { path: 'tareas', component: Blank },
        ]),
      ],
    });
    const router = TestBed.inject(Router);
    TestBed.inject(SwipeBack).start(platform, { setEnabled });
    return { router, setEnabled };
  }

  it('@FR-MOB-001.16 turns the swipe on and off as Paula moves between screens, on iOS', async () => {
    const { router, setEnabled } = await build('ios');
    await router.navigateByUrl('/home');
    await router.navigateByUrl('/courses/ana/c-math');
    await router.navigateByUrl('/tareas?child=ana'); // still on: no second call
    await router.navigateByUrl('/courses');
    expect(setEnabled.mock.calls.map(([o]) => o.enabled)).toEqual([false, true, false]);
  });

  it('@FR-MOB-003.23 is off while the Más grid is open', async () => {
    const { router, setEnabled } = await build('ios');
    await router.navigateByUrl('/courses/ana/c-math');
    const menu = TestBed.inject(MoreMenu);
    menu.toggle();
    TestBed.tick();
    menu.close();
    TestBed.tick();
    expect(setEnabled.mock.calls.map(([o]) => o.enabled)).toEqual([true, false, true]);
  });

  it('does nothing on Android or in a browser', async () => {
    for (const platform of ['android', 'web']) {
      TestBed.resetTestingModule();
      const { router, setEnabled } = await build(platform);
      await router.navigateByUrl('/courses/ana/c-math');
      expect(setEnabled).not.toHaveBeenCalled();
    }
  });

  it('keeps working in an install built before the plugin', async () => {
    const setEnabled = vi.fn(async () => {
      throw new Error('not implemented');
    });
    const { router } = await build('ios', setEnabled);
    await router.navigateByUrl('/courses/ana/c-math');
    await router.navigateByUrl('/home');
    expect(setEnabled).toHaveBeenCalledTimes(2);
  });
});
