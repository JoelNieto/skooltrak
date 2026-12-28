import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { PULL_THRESHOLD, PullToRefresh } from '../family/pull-to-refresh';
import { backAction, BackButton, goBack } from './back-button';
import { MoreMenu } from './more-menu';
import { RETURN_REFRESH_AFTER_MS, ReturnRefresh } from './return-refresh';
import { reloadAll, ScreenRefresh } from './screen-refresh';

/** MOB-001-S06: the family app feels like a phone app. */
describe('backAction (FR-MOB-001.14)', () => {
  it('@FR-MOB-001.14 sends the app to the background on Inicio, sign-in and the school picker', () => {
    expect(backAction('/home', true)).toBe('background');
    expect(backAction('/home?child=ana', false)).toBe('background');
    expect(backAction('/sign-in', false)).toBe('background');
    expect(backAction('/schools', true)).toBe('background');
  });
  it('@FR-MOB-001.14 goes to Inicio from another tab’s main screen', () => {
    expect(backAction('/courses', true)).toBe('home');
    expect(backAction('/messages', true)).toBe('home');
    expect(backAction('/account', true)).toBe('home');
  });
  it('@FR-MOB-001.14 goes back one screen elsewhere, or to Inicio when there is nothing to go back to', () => {
    expect(backAction('/courses/ana/c-math/assignments/a-1', true)).toBe('back');
    expect(backAction('/tareas?child=ana', true)).toBe('back');
    expect(backAction('/messages/direct/d-1', false)).toBe('home');
  });
});

describe('Android back with the Más grid open (FR-MOB-003.23)', () => {
  it('@FR-MOB-003.23 @FR-MOB-001.14 closes the grid and does nothing else', async () => {
    const navigateByUrl = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { url: '/courses', navigateByUrl } }] });
    const menu = TestBed.inject(MoreMenu);
    const back = TestBed.inject(BackButton);
    menu.toggle();

    await back.handle(true);
    expect(menu.open()).toBe(false);
    expect(navigateByUrl).not.toHaveBeenCalled();

    // Closed, back is back again.
    await back.handle(true);
    expect(navigateByUrl).toHaveBeenCalledWith('/home');
  });
});

describe('goBack (the in-app back arrows)', () => {
  afterEach(() => history.replaceState(null, ''));

  it('goes back one screen when the app opened this one', () => {
    history.replaceState({ navigationId: 3 }, '');
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    const navigateByUrl = vi.fn();
    goBack({ navigateByUrl } as never, '/courses');
    expect(back).toHaveBeenCalledOnce();
    expect(navigateByUrl).not.toHaveBeenCalled();
    back.mockRestore();
  });

  it('goes to the screen’s home when nothing in the app opened it', () => {
    for (const state of [null, {}, { navigationId: 1 }]) {
      history.replaceState(state, '');
      const navigateByUrl = vi.fn();
      goBack({ navigateByUrl } as never, '/courses');
      expect(navigateByUrl).toHaveBeenCalledWith('/courses');
    }
    const navigateByUrl = vi.fn();
    goBack({ navigateByUrl } as never);
    expect(navigateByUrl).toHaveBeenCalledWith('/home');
  });
});

describe('ReturnRefresh (FR-MOB-001.12)', () => {
  function build() {
    const refresh = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: ScreenRefresh, useValue: { refresh } }] });
    return { returns: TestBed.inject(ReturnRefresh), refresh };
  }

  it('@FR-MOB-001.12 reloads after a minute or more away, not after a quick switch', () => {
    const { returns, refresh } = build();
    returns.activeChanged(false, 0);
    returns.activeChanged(true, RETURN_REFRESH_AFTER_MS - 1);
    expect(refresh).not.toHaveBeenCalled();

    returns.activeChanged(false, 100_000);
    returns.activeChanged(true, 100_000 + RETURN_REFRESH_AFTER_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('counts from when the app first left, and ignores a return it never left for', () => {
    const { returns, refresh } = build();
    returns.activeChanged(true, 5_000);
    returns.activeChanged(false, 10_000);
    returns.activeChanged(false, 50_000);
    returns.activeChanged(true, 10_000 + RETURN_REFRESH_AFTER_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('ScreenRefresh (FR-MOB-001.12, .13)', () => {
  it('reloads what open screens registered, and forgets a closed screen', async () => {
    const refresh = TestBed.inject(ScreenRefresh);
    const open = vi.fn(async () => undefined);
    const closed = vi.fn(async () => undefined);
    let destroy = () => undefined as void;
    const destroyRef = { onDestroy: (fn: () => void) => (destroy = fn) } as unknown as DestroyRef;
    refresh.register(open);
    refresh.register(closed, destroyRef);
    destroy();
    await refresh.refresh();
    expect(open).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
  });

  it('waits until the reloaded resources settle', async () => {
    const loading = signal(true);
    const resource = { reload: vi.fn(() => true), isLoading: loading };
    setTimeout(() => loading.set(false), 120);
    const started = Date.now();
    await reloadAll([resource]);
    expect(resource.reload).toHaveBeenCalled();
    expect(Date.now() - started).toBeGreaterThanOrEqual(100);
  });
});

describe('PullToRefresh (FR-MOB-001.13)', () => {
  const touch = (y: number, x = 100) => ({ touches: [{ clientX: x, clientY: y }] }) as unknown as TouchEvent;

  function build() {
    const refresh = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: ScreenRefresh, useValue: { refresh } }] });
    const fixture = TestBed.createComponent(PullToRefresh);
    return { pull: fixture.componentInstance, refresh, fixture };
  }

  it('@FR-MOB-001.13 a long enough pull from the top reloads; a short one does not', async () => {
    const { pull, refresh } = build();
    pull.touchStart(touch(100));
    pull.touchMove(touch(100 + PULL_THRESHOLD));
    await pull.touchEnd();
    expect(refresh).not.toHaveBeenCalled();

    pull.touchStart(touch(100));
    pull.touchMove(touch(100 + PULL_THRESHOLD * 2 + 20));
    await pull.touchEnd();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('ignores sideways moves and pulls when the page isn’t at the top', async () => {
    const { pull, refresh } = build();
    pull.touchStart(touch(100, 100));
    pull.touchMove(touch(140, 300));
    pull.touchMove(touch(400, 300));
    await pull.touchEnd();

    Object.defineProperty(window, 'scrollY', { value: 50, configurable: true });
    pull.touchStart(touch(100));
    pull.touchMove(touch(400));
    await pull.touchEnd();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('ignores a pull that starts inside an open dialog (sheet drag)', async () => {
    const { pull, refresh, fixture } = build();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    const inner = document.createElement('div');
    dialog.append(inner);
    document.body.append(dialog);
    try {
      for (const target of [inner, dialog]) {
        const e = { touches: [{ clientX: 100, clientY: 100 }], target } as unknown as TouchEvent;
        pull.touchStart(e);
        pull.touchMove(touch(100 + PULL_THRESHOLD * 2 + 20));
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.pull').classList.contains('active')).toBe(false);
        await pull.touchEnd();
      }
      expect(refresh).not.toHaveBeenCalled();
    } finally {
      dialog.remove();
    }
  });

  it('@FR-MOB-001.13 offline, the pull ends at once', async () => {
    const { pull, refresh } = build();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    pull.touchStart(touch(100));
    pull.touchMove(touch(400));
    await pull.touchEnd();
    online.mockRestore();
    expect(refresh).not.toHaveBeenCalled();
  });
});
