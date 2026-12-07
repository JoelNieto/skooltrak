import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChildSwitcherSheet, SwitcherChild, SwitcherState } from './child-switcher-sheet';

// jsdom has no modal <dialog>: a small stand-in with the same open / close / close-event contract.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});

const SA = { id: 'sa', name: 'Colegio San Agustín' };
const SR = { id: 'sr', name: 'Escuela Santa Rosa' };
const SOFIA: SwitcherChild = { id: 's1', name: 'Sofía Herrera', group: '4.° B', level: 'Primaria', school: SA, alertCount: 3, colorIndex: 0 };
const MATEO: SwitcherChild = { id: 's2', name: 'Mateo Herrera', group: null, school: SA, alertCount: 0, colorIndex: 1 };
const DIEGO: SwitcherChild = { id: 's3', name: 'Diego Herrera', group: '7.° A', school: SR, alertCount: 2, colorIndex: 2 };

@Component({
  imports: [ChildSwitcherSheet],
  template: `
    <ui-child-switcher-sheet
      [children]="children()"
      [selected]="selected()"
      [showAll]="showAll()"
      [showAlerts]="showAlerts()"
      [state]="state()"
      (choose)="chosen.push($event)"
      (retry)="retries = retries + 1"
    />
  `,
})
class Host {
  children = signal<SwitcherChild[]>([SOFIA, MATEO]);
  selected = signal('s1');
  showAll = signal(true);
  showAlerts = signal(true);
  state = signal<SwitcherState>('ready');
  chosen: string[] = [];
  retries = 0;
}

function setup(configure?: (host: Host) => void) {
  vi.useFakeTimers();
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  configure?.(fixture.componentInstance);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const flush = async () => {
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    fixture.detectChanges();
  };
  const open = async () => {
    el.querySelector<HTMLButtonElement>('ui-selector-pill button')?.click();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  };
  const rows = () => [...el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
  return { fixture, el, host: fixture.componentInstance, open, flush, rows };
}

afterEach(() => vi.useRealTimers());

describe('ChildSwitcherSheet', () => {
  it('renders nothing for one child or none', () => {
    const { el } = setup((h) => h.children.set([SOFIA]));
    expect(el.querySelector('ui-selector-pill')).toBeNull();
    expect(el.querySelector('ui-sheet')).toBeNull();
  });

  it('the pill names the child by first name, with a dot for alerts elsewhere', () => {
    const { el } = setup();
    const pill = el.querySelector('ui-selector-pill button') as HTMLElement;
    expect(pill.textContent).toContain('Sofía');
    expect(pill.textContent).not.toContain('Herrera');
    expect(pill.querySelector('.sr-only')).toBeNull(); // Mateo has none
  });

  it('shows the dot when another child has alerts, and not on Todos or without showAlerts', () => {
    const a = setup((h) => h.selected.set('s2'));
    expect(a.el.querySelector('ui-selector-pill .sr-only')?.textContent).toContain('hay alertas en otros hijos');
    TestBed.resetTestingModule();
    const b = setup((h) => h.selected.set('all'));
    expect(b.el.querySelector('ui-selector-pill')?.textContent).toContain('Todos los hijos');
    expect(b.el.querySelector('ui-selector-pill .sr-only')).toBeNull();
    TestBed.resetTestingModule();
    const c = setup((h) => {
      h.selected.set('s2');
      h.showAlerts.set(false);
    });
    expect(c.el.querySelector('ui-selector-pill .sr-only')).toBeNull();
  });

  it('lists Todos first with the counts, then each child with group, level and alerts', async () => {
    const { open, rows } = setup();
    await open();
    const all = rows();
    expect(all).toHaveLength(3);
    expect(all[0].textContent).toContain('Todos los hijos');
    expect(all[0].textContent).toContain('2 hijos');
    expect(all[0].textContent).not.toContain('escuelas');
    expect(all[0].textContent).toContain('3');
    expect(all[1].textContent).toContain('4.° B · Primaria');
    expect(all[1].getAttribute('aria-label')).toBe('Sofía Herrera, 4.° B, Colegio San Agustín, 3 alertas');
    expect(all[1].getAttribute('aria-checked')).toBe('true');
    expect(all[2].textContent).toContain('Sin grupo');
    expect(all[2].textContent).toContain('Al día');
    expect(all[2].getAttribute('aria-label')).toBe('Mateo Herrera, Sin grupo, Colegio San Agustín, al día');
  });

  it('groups under school headings only when the children span several schools', async () => {
    const one = setup();
    await one.open();
    expect(one.el.querySelector('[data-testid="switcher-school"]')).toBeNull();
    TestBed.resetTestingModule();
    const two = setup((h) => h.children.set([SOFIA, MATEO, DIEGO]));
    await two.open();
    const headings = [...two.el.querySelectorAll('[data-testid="switcher-school"]')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Colegio San Agustín', 'Escuela Santa Rosa']);
    expect(two.rows()[0].textContent).toContain('3 hijos · 2 escuelas');
    expect(two.rows()[0].getAttribute('aria-label')).toBe('Todos los hijos, 3 hijos, 2 escuelas, 5 alertas');
  });

  it('names the chosen child\'s group and school by the pill only across several schools (BR-MOB-005.3)', () => {
    const detail = (el: HTMLElement) => el.querySelector('[data-testid="child-detail"]');
    expect(detail(setup().el)).toBeNull();
    TestBed.resetTestingModule();
    const two = setup((h) => h.children.set([SOFIA, MATEO, DIEGO]));
    expect(detail(two.el)?.textContent?.trim()).toBe('4.° B · Colegio San Agustín');
    two.host.selected.set('s2');
    two.fixture.detectChanges();
    expect(detail(two.el)?.textContent?.trim()).toBe('Sin grupo · Colegio San Agustín');
    two.host.selected.set('s3');
    two.fixture.detectChanges();
    expect(detail(two.el)?.textContent?.trim()).toBe('7.° A · Escuela Santa Rosa');
    two.host.selected.set('all');
    two.fixture.detectChanges();
    expect(detail(two.el)).toBeNull();
  });

  it('drops Todos, the counts and the dot on screens without them', async () => {
    const { open, rows, el } = setup((h) => {
      h.showAll.set(false);
      h.showAlerts.set(false);
    });
    await open();
    expect(rows()).toHaveLength(2);
    expect(el.querySelector('[data-testid="switcher-count"]')).toBeNull();
    expect(el.textContent).not.toContain('Al día');
    expect(rows()[0].getAttribute('aria-label')).toBe('Sofía Herrera, 4.° B, Colegio San Agustín');
  });

  it('tapping a row emits the choice and closes the sheet', async () => {
    const { open, rows, host, flush, el } = setup();
    await open();
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(true);
    rows()[2].click();
    await flush();
    expect(host.chosen).toEqual(['s2']);
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(false);
  });

  it('closing without choosing emits nothing', async () => {
    const { open, host, flush, el } = setup();
    await open();
    (el.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await flush();
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    expect(host.chosen).toEqual([]);
  });

  it('shows skeleton rows while loading and "Reintentar" on error', async () => {
    const loading = setup((h) => {
      h.children.set([]);
      h.state.set('loading');
    });
    await loading.open();
    expect(loading.el.querySelectorAll('[data-testid="switcher-skeleton"]')).toHaveLength(3);
    expect(loading.el.querySelector('button[role="radio"]')).toBeNull();
    TestBed.resetTestingModule();
    const failed = setup((h) => {
      h.children.set([]);
      h.state.set('error');
    });
    await failed.open();
    const retry = [...failed.el.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement;
    retry.click();
    expect(failed.host.retries).toBe(1);
  });
});
