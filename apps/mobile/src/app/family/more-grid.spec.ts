import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MoreMenu } from '../core/more-menu';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { Session } from '../core/session';
import { BadgePulse } from './badge-pop';
import { homeChild, MoreGrid } from './more-grid';

@Component({ template: '' })
class Blank {}

const school = (id: string, name: string, organizationId = 'org-1', children = [{ id: 'ana' }]) => ({
  id,
  name,
  organizationId,
  children,
});
const store = (id: string, name: string) => ({ id, name, slug: id, currencyCode: 'USD', logoUrl: null });
const mine = [school('a', 'Colegio A'), school('b', 'Colegio B'), school('other', 'Colegio Norte', 'org-2')];

const unread = signal(0);
const canSwitch = signal(false);
let http: HttpTestingController;
let fixture: ComponentFixture<MoreGrid>;

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function render(answer: unknown[] | 'fail' = []): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [MoreGrid],
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Session, useValue: { user: signal({ id: 'u1', name: 'Paula', email: 'p@x.test' }) } },
      { provide: MySchools, useValue: { active: signal(mine[0]), schools: signal(mine), canSwitch } },
      { provide: NotificationCount, useValue: { unread } },
      { provide: BadgePulse, useValue: { at: signal({ messages: 0, notifications: 0 }) } },
    ],
  });
  http = TestBed.inject(HttpTestingController);
  fixture = TestBed.createComponent(MoreGrid);
  await settle();
  const request = http.expectOne('/api/v1/store/public/schools');
  if (answer === 'fail') request.flush('', { status: 500, statusText: 'Error' });
  else request.flush(answer);
  await settle();
  return fixture.nativeElement as HTMLElement;
}

async function open(): Promise<void> {
  TestBed.inject(MoreMenu).toggle();
  await settle();
}

const tiles = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLAnchorElement>('[aria-label="Más opciones"] a')].map(
    (a) => `${a.querySelector('.tile-label')?.textContent?.trim()} ${a.getAttribute('href')}`,
  );
const tile = (el: HTMLElement, id: string) => el.querySelector<HTMLAnchorElement>(`[data-testid="more-${id}"]`);

beforeEach(() => {
  localStorage.clear();
  unread.set(0);
  canSwitch.set(false);
});

describe('the Más grid (MOB-003-S16)', () => {
  it('@FR-MOB-003.21 has Tareas and Horario on Inicio’s child, Notificaciones with its count and Mi cuenta', async () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'beto');
    unread.set(3);
    const el = await render();
    await open();

    expect(tiles(el)).toEqual([
      'Tareas /tareas?child=beto',
      'Horario /schedule?child=beto',
      'Notificaciones /notifications',
      'Mi cuenta /account',
    ]);
    expect(tile(el, 'notifications')?.getAttribute('aria-label')).toBe('Notificaciones, 3 sin leer');
    expect(el.querySelector('[data-testid="menu-unread"]')?.textContent?.trim()).toBe('3');
  });

  it('leaves the child to each screen on Todos, and shows no count with nothing unread', async () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'all');
    const el = await render();
    await open();
    expect(tile(el, 'tareas')?.getAttribute('href')).toBe('/tareas');
    expect(el.querySelector('[data-testid="menu-unread"]')).toBeNull();
    expect(tile(el, 'notifications')?.getAttribute('aria-label')).toBeNull();
  });

  it('caps the count at 99+', async () => {
    unread.set(120);
    const el = await render();
    expect(el.querySelector('[data-testid="menu-unread"]')?.textContent?.trim()).toBe('99+');
  });

  it('@FR-MOB-003.21 reads Inicio’s choice again each time it opens', async () => {
    const el = await render();
    await open();
    expect(tile(el, 'schedule')?.getAttribute('href')).toBe('/schedule');

    await open(); // closes
    localStorage.setItem('skooltrak.home.selection.u1', 'ana');
    await open();
    expect(tile(el, 'schedule')?.getAttribute('href')).toBe('/schedule?child=ana');
  });

  it('reads Inicio’s choice per user', () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'ana');
    expect(homeChild('u1')).toBe('ana');
    expect(homeChild('u2')).toBeNull();
    expect(homeChild(undefined)).toBeNull();
  });

  it('@FR-MOB-003.23 is out of reach until it opens', async () => {
    const el = await render();
    expect(el.hasAttribute('inert')).toBe(true);
    await open();
    expect(el.hasAttribute('inert')).toBe(false);
    expect(el.classList).toContain('open');
  });

  it('@FR-MOB-003.23 uses two columns for exactly four tiles, else three', async () => {
    const el = await render();
    const grid = el.querySelector('ul');
    expect(grid?.classList).toContain('two');
    canSwitch.set(true);
    await settle();
    expect(grid?.classList).not.toContain('two');
  });

  it('@FR-MOB-001.6 offers "Cambiar colegio" only when there is another school', async () => {
    const el = await render();
    expect(tile(el, 'schools')).toBeNull();
    canSwitch.set(true);
    await settle();
    expect(tile(el, 'schools')?.getAttribute('href')).toBe('/schools');
    expect(tiles(el).slice(-2)).toEqual(['Cambiar colegio /schools', 'Mi cuenta /account']);
  });

  it('@FR-MOB-003.23 closes on any tile', async () => {
    const el = await render();
    await open();
    tile(el, 'account')?.click();
    expect(TestBed.inject(MoreMenu).open()).toBe(false);
  });
});

describe('the Más grid: the Tienda tiles (STO-001-S11)', () => {
  it('@FR-STO-001.23 shows one "Tienda" tile after Horario', async () => {
    const el = await render([store('a', 'Colegio A')]);
    expect(tiles(el)).toEqual([
      'Tareas /tareas',
      'Horario /schedule',
      'Tienda /store/a',
      'Notificaciones /notifications',
      'Mi cuenta /account',
    ]);
  });

  it('@FR-STO-001.23 names each school when there are several stores', async () => {
    const el = await render([store('a', 'Colegio A'), store('b', 'Colegio B')]);
    expect(tiles(el).slice(2, 4)).toEqual(['Tienda · Colegio A /store/a', 'Tienda · Colegio B /store/b']);
  });

  it('@BR-STO-001.3 ignores a school without her children and another organization’s', async () => {
    const el = await render([store('no-child', 'Anexo'), store('other', 'Colegio Norte')]);
    expect(tile(el, 'store')).toBeNull();
  });

  it('has no tile with no store, or when the list fails, and the rest still works', async () => {
    for (const answer of [[], 'fail'] as const) {
      TestBed.resetTestingModule();
      const el = await render(answer === 'fail' ? 'fail' : []);
      expect(tile(el, 'store')).toBeNull();
      expect(tile(el, 'tareas')).not.toBeNull();
      expect(tile(el, 'account')).not.toBeNull();
    }
  });
});
