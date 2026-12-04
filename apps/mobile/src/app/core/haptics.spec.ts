import { TestBed } from '@angular/core/testing';
import { ImpactStyle, NotificationType } from '@capacitor/haptics';
import { DayStrip } from '../family/day-strip';
import { PULL_THRESHOLD, PullToRefresh } from '../family/pull-to-refresh';
import { ChildSwitcher } from '../home/child-switcher';
import { HAPTICS_PLUGIN, Haptics, hapticsPluginFor, HapticsPlugin } from './haptics';
import { ScreenRefresh } from './screen-refresh';

/** MOB-001-S12: a light touch back. */
function fakePlugin() {
  return {
    impact: vi.fn().mockResolvedValue(undefined),
    notification: vi.fn().mockResolvedValue(undefined),
    selectionChanged: vi.fn().mockResolvedValue(undefined),
  } satisfies HapticsPlugin;
}

describe('hapticsPluginFor (BR-MOB-001.13)', () => {
  it('@BR-MOB-001.13 uses the plugin on iOS when the install has it, nowhere else', () => {
    const plugin = fakePlugin();
    expect(hapticsPluginFor('ios', true, plugin)).toBe(plugin);
    expect(hapticsPluginFor('ios', false, plugin)).toBeNull(); // built before the plugin, updated live
    expect(hapticsPluginFor('android', true, plugin)).toBeNull(); // ignores the touch-feedback setting
    expect(hapticsPluginFor('web', false, plugin)).toBeNull();
  });
});

describe('Haptics (FR-MOB-001.21)', () => {
  function build(plugin: HapticsPlugin | null) {
    TestBed.configureTestingModule({ providers: [{ provide: HAPTICS_PLUGIN, useValue: plugin }] });
    return TestBed.inject(Haptics);
  }

  it('@FR-MOB-001.21 each moment calls its own kind of tap', () => {
    const plugin = fakePlugin();
    const haptics = build(plugin);
    haptics.light();
    expect(plugin.impact).toHaveBeenCalledWith({ style: ImpactStyle.Light });
    haptics.success();
    expect(plugin.notification).toHaveBeenLastCalledWith({ type: NotificationType.Success });
    haptics.error();
    expect(plugin.notification).toHaveBeenLastCalledWith({ type: NotificationType.Error });
    haptics.selection();
    expect(plugin.selectionChanged).toHaveBeenCalledTimes(1);
  });

  it('@BR-MOB-001.13 without the plugin nothing happens, and a failing plugin changes nothing', async () => {
    expect(() => build(null).success()).not.toThrow();
    TestBed.resetTestingModule();
    const plugin = fakePlugin();
    plugin.impact.mockRejectedValue(new Error('not implemented'));
    plugin.selectionChanged.mockImplementation(() => {
      throw new Error('boom');
    });
    const haptics = build(plugin);
    expect(() => haptics.light()).not.toThrow();
    expect(() => haptics.selection()).not.toThrow();
    await Promise.resolve();
  });
});

describe('the moments that tap (FR-MOB-001.21)', () => {
  const haptics = { light: vi.fn(), success: vi.fn(), error: vi.fn(), selection: vi.fn() };
  beforeEach(() => Object.values(haptics).forEach((f) => f.mockClear()));

  it('@FR-MOB-001.21 a refresh taps once as the spinner starts, not while pulling or for a short pull', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ScreenRefresh, useValue: { refresh: vi.fn(async () => undefined) } },
        { provide: Haptics, useValue: haptics },
      ],
    });
    const pull = TestBed.createComponent(PullToRefresh).componentInstance;
    const touch = (y: number) => ({ touches: [{ clientX: 100, clientY: y }] }) as unknown as TouchEvent;

    pull.touchStart(touch(100));
    pull.touchMove(touch(100 + PULL_THRESHOLD));
    await pull.touchEnd();
    expect(haptics.light).not.toHaveBeenCalled();

    pull.touchStart(touch(100));
    pull.touchMove(touch(100 + PULL_THRESHOLD * 2 + 20));
    expect(haptics.light).not.toHaveBeenCalled(); // still pulling
    await pull.touchEnd();
    expect(haptics.light).toHaveBeenCalledTimes(1);
  });

  it('@FR-MOB-001.21 choosing another day ticks; tapping the chosen one does not', () => {
    TestBed.configureTestingModule({ providers: [{ provide: Haptics, useValue: haptics }] });
    const fixture = TestBed.createComponent(DayStrip);
    fixture.componentRef.setInput('label', 'Elegir día');
    fixture.componentRef.setInput('pickable', true);
    fixture.componentRef.setInput('selected', 'mon');
    fixture.componentRef.setInput('days', [
      { key: 'mon', short: 'L', label: 'lunes', date: 1, today: false },
      { key: 'tue', short: 'M', label: 'martes', date: 2, today: false },
    ]);
    fixture.detectChanges();
    const [mon, tue] = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    mon.click();
    expect(haptics.selection).not.toHaveBeenCalled();
    tue.click();
    expect(haptics.selection).toHaveBeenCalledTimes(1);
  });

  it('@FR-MOB-001.21 choosing another child ticks; tapping the chosen one does not', () => {
    TestBed.configureTestingModule({ providers: [{ provide: Haptics, useValue: haptics }] });
    const fixture = TestBed.createComponent(ChildSwitcher);
    fixture.componentRef.setInput('selected', 'ana');
    fixture.componentRef.setInput('children', [
      { studentId: 'ana', name: 'Ana', alertCount: 0, classGroup: null, school: { name: 'Colegio' } },
      { studentId: 'luis', name: 'Luis', alertCount: 0, classGroup: null, school: { name: 'Colegio' } },
    ]);
    fixture.detectChanges();
    const buttons = [...(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)];
    buttons.find((b) => b.textContent?.includes('Ana'))?.click();
    expect(haptics.selection).not.toHaveBeenCalled();
    buttons.find((b) => b.textContent?.includes('Luis'))?.click();
    expect(haptics.selection).toHaveBeenCalledTimes(1);
  });
});
