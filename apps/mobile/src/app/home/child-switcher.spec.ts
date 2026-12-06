import { ParentChildSummary } from '@/shared';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Haptics } from '../core/haptics';
import { ChildAvatar } from '../family/child-avatar';
import { ChildSwitcher } from './child-switcher';

/** DSG-001-S04: children as avatars, the chosen one ringed, a dot for alerts. */
function child(
  id: string,
  name: string,
  alertCount: number,
  school = 'sch-1',
  group: string | null = '7°A',
): ParentChildSummary {
  return {
    studentId: id,
    name,
    organizationId: 'org-1',
    classGroup: group ? { id: 'g', name: group } : null,
    school: { id: school, name: school === 'sch-1' ? 'Colegio E2E' : 'Colegio Norte' },
    alertCount,
  };
}

function build(inputs: Record<string, unknown>) {
  const haptics = { selection: vi.fn() };
  TestBed.configureTestingModule({ providers: [{ provide: Haptics, useValue: haptics }] });
  const fixture = TestBed.createComponent(ChildSwitcher);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: RegExp) =>
    [...el.querySelectorAll('button')].find((b) => name.test(b.getAttribute('aria-label') ?? '')) as HTMLButtonElement;
  return { fixture, el, haptics, button };
}

const family = [child('ana', 'Ana E2E', 2), child('beto', 'Beto E2E', 0)];

describe('ChildSwitcher (FR-DSG-001.7)', () => {
  it('@FR-DSG-001.7 rings and presses whoever is selected, and names buttons in full', () => {
    const { fixture, el, button } = build({ children: family, selected: 'all' });
    expect(button(/^Todos, 2 hijos$/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/^Ana E2E/).getAttribute('aria-pressed')).toBe('false');
    expect(el.querySelectorAll('.av-on')).toHaveLength(1);

    fixture.componentRef.setInput('selected', 'ana');
    fixture.detectChanges();
    expect(button(/^Todos/).getAttribute('aria-pressed')).toBe('false');
    expect(button(/^Ana E2E/).getAttribute('aria-pressed')).toBe('true');
    expect(button(/^Ana E2E/).querySelector('.av-on')).not.toBeNull();
    expect(button(/^Beto E2E/).querySelector('.av-on')).toBeNull();
  });

  it('@FR-DSG-001.7 shows the first name under the avatar, coloured by order', () => {
    const { fixture, button } = build({ children: family, selected: 'all' });
    expect(button(/^Beto E2E/).querySelector('.name')?.textContent).toBe('Beto');
    const avatars = fixture.debugElement
      .queryAll(By.directive(ChildAvatar))
      .map((d) => d.componentInstance as ChildAvatar);
    expect(avatars.map((a) => a.colorIndex())).toEqual([0, 1]);
    expect(avatars.map((a) => a.size())).toEqual([3, 3]);
  });

  it('@FR-DSG-001.7 puts a dot and the count in the name only with showAlerts and alerts', () => {
    const { fixture, el, button } = build({ children: family, selected: 'all' });
    expect(el.querySelectorAll('[data-testid="child-alert-dot"]')).toHaveLength(1);
    expect(button(/Ana E2E, 2 alertas$/).querySelector('[data-testid="child-alert-dot"]')).not.toBeNull();
    expect(button(/^Beto E2E$/).querySelector('[data-testid="child-alert-dot"]')).toBeNull();

    fixture.componentRef.setInput('showAlerts', false);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="child-alert-dot"]')).toHaveLength(0);
    expect(button(/^Ana E2E$/)).toBeDefined();
  });

  it('@FR-DSG-001.7 says "1 alerta" for one, and "1 hijo" on Todos for a single child', () => {
    const { button } = build({ children: [child('ana', 'Ana E2E', 1)], selected: 'all' });
    expect(button(/^Ana E2E, 1 alerta$/)).toBeDefined();
    expect(button(/^Todos, 1 hijo$/)).toBeDefined();
  });

  it('@FR-DSG-001.7 hides Todos when showAll is off', () => {
    const { el } = build({ children: family, selected: 'ana', showAll: false });
    expect(el.textContent).not.toContain('Todos');
    expect(el.querySelectorAll('button')).toHaveLength(2);
  });

  it('@FR-DSG-001.7 shows the group under the row for one child, with the school only across schools', () => {
    const one = build({ children: family, selected: 'ana' });
    expect(one.el.querySelector('[data-testid="child-detail"]')?.textContent?.trim()).toBe('7°A');

    TestBed.resetTestingModule();
    const many = build({
      children: [child('ana', 'Ana E2E', 0), child('nico', 'Nico P', 0, 'sch-2', null)],
      selected: 'nico',
    });
    expect(many.el.querySelector('[data-testid="child-detail"]')?.textContent?.trim()).toBe(
      'Sin grupo · Colegio Norte',
    );
  });

  it('@FR-DSG-001.7 shows no detail on Todos', () => {
    const { el } = build({ children: family, selected: 'all' });
    expect(el.querySelector('[data-testid="child-detail"]')).toBeNull();
  });

  it('@FR-MOB-001.21 ticks when the choice changes and emits it', () => {
    const { fixture, haptics, button } = build({ children: family, selected: 'ana' });
    const chosen: string[] = [];
    fixture.componentInstance.choose.subscribe((v) => chosen.push(v));
    button(/^Ana E2E/).click();
    expect(haptics.selection).not.toHaveBeenCalled();
    button(/^Beto E2E/).click();
    expect(haptics.selection).toHaveBeenCalledTimes(1);
    expect(chosen).toEqual(['ana', 'beto']);
  });
});
