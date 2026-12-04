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
        { provide: Session, useValue: { user: signal({ id: 'u1', name: 'Paula Ríos', email: 'paula@example.com' }) } },
        { provide: MySchools, useValue: { active: signal(null), canSwitch: signal(false) } },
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
