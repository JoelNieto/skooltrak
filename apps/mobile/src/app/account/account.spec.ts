import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { Push } from '../core/push';
import { Session } from '../core/session';
import { BadgePulse } from '../family/badge-pop';
import { Account, homeChild } from './account';

describe('Más (MOB-003-S14)', () => {
  const unread = signal(0);
  let fixture: ComponentFixture<Account>;

  async function render(): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [Account],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'u1', name: 'Paula Ríos', email: 'paula@example.com' }) } },
        { provide: MySchools, useValue: { active: signal(null), schools: signal([]), canSwitch: signal(false) } },
        { provide: Push, useValue: { status: signal('unsupported') } },
        { provide: NotificationCount, useValue: { unread } },
        { provide: BadgePulse, useValue: { at: signal({ messages: 0, notifications: 0 }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Account);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    localStorage.clear();
    unread.set(0);
  });

  it('@FR-MOB-003.21 lists Tareas, Horario and Notificaciones above the account, on Inicio’s child', async () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'beto');
    unread.set(3);
    const el = await render();

    const rows = [...el.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Pantallas"] a')];
    expect(rows.map((r) => r.querySelector('span')?.textContent?.trim())).toEqual(['Tareas', 'Horario de clases', 'Notificaciones']);
    expect(rows[0].getAttribute('href')).toBe('/tareas?child=beto');
    expect(rows[1].getAttribute('href')).toBe('/schedule?child=beto');
    expect(rows[2].getAttribute('href')).toBe('/notifications');
    expect(rows[2].getAttribute('aria-label')).toBe('Notificaciones, 3 sin leer');
    expect(el.querySelector('[data-testid="menu-unread"]')?.textContent?.trim()).toBe('3');
    // The account follows, as before.
    expect(el.textContent).toContain('paula@example.com');
    expect(el.textContent).toContain('Cerrar sesión');
  });

  it('leaves the child to each screen on Todos, and shows no count with nothing unread', async () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'all');
    const el = await render();
    expect(el.querySelector('[data-testid="tareas-link"]')?.getAttribute('href')).toBe('/tareas');
    expect(el.querySelector('[data-testid="menu-unread"]')).toBeNull();
    expect(el.querySelector('[data-testid="notifications-link"]')?.getAttribute('aria-label')).toBeNull();
  });

  it('reads Inicio’s choice per user', () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'ana');
    expect(homeChild('u1')).toBe('ana');
    expect(homeChild('u2')).toBeNull();
    expect(homeChild(undefined)).toBeNull();
  });
});

describe('Más: the Tienda rows (STO-001-S11)', () => {
  const school = (id: string, name: string, organizationId = 'org-1', children = [{ id: 'ana' }]) => ({
    id,
    name,
    organizationId,
    children,
  });
  const store = (id: string, name: string) => ({ id, name, slug: id, currencyCode: 'USD', logoUrl: null });
  const mine = [school('a', 'Colegio A'), school('b', 'Colegio B'), school('other', 'Colegio Norte', 'org-2')];
  let http: HttpTestingController;
  let fixture: ComponentFixture<Account>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  async function render(answer: unknown[] | 'fail'): Promise<HTMLElement> {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Account],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'u1', name: 'Paula', email: 'p@x.test' }) } },
        { provide: MySchools, useValue: { active: signal(mine[0]), schools: signal(mine), canSwitch: signal(true) } },
        { provide: Push, useValue: { status: signal('unsupported') } },
        { provide: NotificationCount, useValue: { unread: signal(0) } },
        { provide: BadgePulse, useValue: { at: signal({ messages: 0, notifications: 0 }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Account);
    await settle();
    const request = http.expectOne('/api/v1/store/public/schools');
    if (answer === 'fail') request.flush('', { status: 500, statusText: 'Error' });
    else request.flush(answer);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  const rows = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Pantallas"] a')].map(
      (a) => `${a.querySelector('span')?.textContent?.trim()} ${a.getAttribute('href')}`,
    );

  it('@FR-STO-001.23 shows one "Tienda" row after Horario', async () => {
    const el = await render([store('a', 'Colegio A')]);
    expect(rows(el)).toEqual(['Tareas /tareas', 'Horario de clases /schedule', 'Tienda /store/a', 'Notificaciones /notifications']);
  });

  it('@FR-STO-001.23 names each school when there are several stores', async () => {
    const el = await render([store('a', 'Colegio A'), store('b', 'Colegio B')]);
    expect(rows(el).slice(2, 4)).toEqual(['Tienda · Colegio A /store/a', 'Tienda · Colegio B /store/b']);
  });

  it('@BR-STO-001.3 ignores a school without her children and another organization’s', async () => {
    const el = await render([store('no-child', 'Anexo'), store('other', 'Colegio Norte')]);
    expect(el.querySelector('[data-testid="store-link"]')).toBeNull();
  });

  it('has no row with no store, or when the list fails, and Más still works', async () => {
    for (const answer of [[], 'fail'] as const) {
      TestBed.resetTestingModule();
      const el = await render(answer === 'fail' ? 'fail' : []);
      expect(el.querySelector('[data-testid="store-link"]')).toBeNull();
      expect(el.querySelector('[data-testid="tareas-link"]')).not.toBeNull();
      expect(el.textContent).toContain('Cerrar sesión');
    }
  });
});
