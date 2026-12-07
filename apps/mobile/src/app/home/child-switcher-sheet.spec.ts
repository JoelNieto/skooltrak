import { ParentChildSummary } from '@/shared';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Haptics } from '../core/haptics';
import { MySchools } from '../core/my-schools';
import { switcherPill, switcherRow, switcherRows } from '../family/switcher-testing';
import { ChildSwitcherPill } from './child-switcher-sheet';

/** MOB-005-S02: the pill and sheet that replace the avatar row. */
function child(id: string, name: string, alertCount: number, school = 'sch-1', group: string | null = '7°A'): ParentChildSummary {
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
  TestBed.configureTestingModule({
    providers: [
      { provide: Haptics, useValue: haptics },
      { provide: MySchools, useValue: { schools: signal([{ id: 'sch-1', logoUrl: 'https://logo/e2e.png' }]) } },
    ],
  });
  const fixture = TestBed.createComponent(ChildSwitcherPill);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const choose = vi.fn();
  fixture.componentInstance.choose.subscribe(choose);
  const open = async () => {
    switcherPill(el)?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, el, haptics, choose, open };
}

const family = [child('ana', 'Ana E2E', 2), child('beto', 'Beto E2E', 0)];

describe('ChildSwitcherPill (FR-MOB-005.6 to .8)', () => {
  it('@FR-MOB-005.6 shows the pill with the child’s first name, opens the sheet, and shows nothing for one child', async () => {
    const { el, open, fixture } = build({ children: family, selected: 'ana' });
    expect(switcherPill(el)?.textContent).toContain('Ana');
    expect(switcherPill(el)?.textContent).not.toContain('E2E');
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    await open();
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(true);
    expect(el.querySelector('h2')?.textContent).toContain('Ver información de');

    fixture.componentRef.setInput('children', [family[0]]);
    fixture.detectChanges();
    expect(el.classList).toContain('hidden');
    expect(el.querySelector('ui-selector-pill')).toBeNull();
  });

  it('@FR-MOB-005.7 lists the children in order with group and no counts when the screen does not ask for them', async () => {
    const { el, open } = build({ children: family, selected: 'ana' });
    await open();
    expect(switcherRows(el).map((r) => r.getAttribute('aria-label'))).toEqual([
      'Ana E2E, 7°A, Colegio E2E',
      'Beto E2E, 7°A, Colegio E2E',
    ]);
    expect(el.querySelector('[data-testid="switcher-count"]')).toBeNull();
    expect(el.querySelector('[data-testid="switcher-school"]')).toBeNull();
    expect(el.querySelector('[data-testid="child-detail"]')).toBeNull();
  });

  it('@FR-MOB-005.7 on Inicio adds Todos, the counts, "Al día" and the dot, and groups by school with the crest', async () => {
    const { el, open } = build({
      children: [...family, child('nico', 'Nico P', 0, 'sch-2', null)],
      selected: 'beto',
      showAll: true,
      showAlerts: true,
    });
    expect(el.querySelector('ui-selector-pill .sr-only')?.textContent).toContain('hay alertas en otros hijos');
    expect(el.querySelector('[data-testid="child-detail"]')?.textContent?.trim()).toBe('7°A · Colegio E2E');
    await open();
    expect(switcherRows(el)[0].getAttribute('aria-label')).toBe('Todos los hijos, 3 hijos, 2 escuelas, 2 alertas');
    expect(switcherRow(el, 'Ana E2E')?.textContent).toContain('2');
    expect(switcherRow(el, 'Beto E2E')?.textContent).toContain('Al día');
    expect(switcherRow(el, 'Nico P')?.textContent).toContain('Sin grupo');
    const headings = [...el.querySelectorAll('[data-testid="switcher-school"]')];
    expect(headings.map((h) => h.textContent?.trim())).toEqual(['Colegio E2E', 'Colegio Norte']);
    expect(headings[0].querySelector('img')?.getAttribute('src')).toBe('https://logo/e2e.png');
    expect(headings[1].querySelector('img')).toBeNull();
  });

  it('@FR-MOB-005.8 a new choice closes the sheet, emits and gives the selection haptic', async () => {
    const { el, open, choose, haptics } = build({ children: family, selected: 'ana' });
    await open();
    switcherRow(el, 'Beto E2E')?.click();
    expect(choose).toHaveBeenCalledWith('beto');
    expect(haptics.selection).toHaveBeenCalledTimes(1);
  });

  it('@FR-MOB-005.8 choosing the current child gives no haptic; closing without choosing emits nothing', async () => {
    const { el, open, choose, haptics } = build({ children: family, selected: 'ana' });
    await open();
    switcherRow(el, 'Ana E2E')?.click();
    expect(choose).toHaveBeenCalledWith('ana');
    expect(haptics.selection).not.toHaveBeenCalled();

    await open();
    el.querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]')?.click();
    expect(choose).toHaveBeenCalledTimes(1);
    expect(haptics.selection).not.toHaveBeenCalled();
  });
});
