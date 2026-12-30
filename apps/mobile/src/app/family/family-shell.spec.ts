import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Connectivity } from '../core/connectivity';
import { MoreMenu } from '../core/more-menu';
import { MySchools } from '../core/my-schools';
import { NotificationCount } from '../core/notification-count';
import { Push } from '../core/push';
import { Session } from '../core/session';
import { Unread } from '../core/unread';
import { BadgePulse } from './badge-pop';
import { FamilyShell, isFullScreen } from './family-shell';

@Component({ template: '' })
class Blank {}

describe('the floating bar and Más (FR-MOB-003.23)', () => {
  let fixture: ComponentFixture<FamilyShell>;
  let el: HTMLElement;
  let router: Router;

  async function render(url = '/home'): Promise<void> {
    TestBed.configureTestingModule({
      imports: [FamilyShell],
      providers: [
        provideRouter(['home', 'courses', 'messages', 'account'].map((path) => ({ path, component: Blank }))),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Session, useValue: { user: signal({ id: 'u1' }) } },
        { provide: MySchools, useValue: { active: signal(null), schools: signal([]), canSwitch: signal(false) } },
        { provide: Unread, useValue: { total: signal(0), refresh: async () => undefined } },
        { provide: NotificationCount, useValue: { unread: signal(0), refresh: async () => undefined } },
        { provide: BadgePulse, useValue: { at: signal({ messages: 0, notifications: 0 }) } },
        { provide: Push, useValue: { start: async () => undefined } },
        { provide: Connectivity, useValue: { offline: signal(false), savedAt: signal(null) } },
      ],
    });
    router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    fixture = TestBed.createComponent(FamilyShell);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  }

  const more = () => el.querySelector<HTMLButtonElement>('[data-testid="more-tab"]') as HTMLButtonElement;
  const inicio = () => el.querySelector<HTMLAnchorElement>('.tab-row a[href="/home"]') as HTMLAnchorElement;
  const isOpen = () => TestBed.inject(MoreMenu).open();

  async function openMore(): Promise<void> {
    more().click();
    await fixture.whenStable();
  }

  it('@FR-MOB-003.23 is a button that opens the grid in the same bar, and only Más looks chosen', async () => {
    await render();
    expect(more().getAttribute('aria-expanded')).toBe('false');
    expect(more().getAttribute('aria-controls')).toBe('more-grid');
    expect(more().classList).not.toContain('tab-active');

    await openMore();
    expect(more().getAttribute('aria-expanded')).toBe('true');
    expect(more().classList).toContain('tab-active');
    expect(el.querySelector('nav.tabs')?.classList).toContain('open');
    expect(el.querySelector('nav.tabs #more-grid')).not.toBeNull();
    // The current tab is still the current page.
    expect(inicio().getAttribute('aria-current')).toBe('page');

    await openMore();
    expect(isOpen()).toBe(false);
  });

  it('@FR-MOB-003.23 looks chosen on Mi cuenta while closed', async () => {
    await render('/account');
    expect(more().classList).toContain('tab-active');
    expect(more().getAttribute('aria-current')).toBe('page');
  });

  it('@FR-MOB-003.23 closes on the scrim and on the current tab', async () => {
    await render();
    await openMore();
    el.querySelector<HTMLElement>('[data-testid="more-scrim"]')?.click();
    expect(isOpen()).toBe(false);

    await openMore();
    inicio().click();
    expect(isOpen()).toBe(false);
  });

  it('@FR-MOB-003.23 closes on Escape and returns focus to Más', async () => {
    await render();
    document.body.appendChild(el);
    await openMore();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(more());
    el.remove();
  });

  it('@FR-MOB-003.23 closes on any navigation', async () => {
    await render();
    await openMore();
    await router.navigateByUrl('/courses');
    expect(isOpen()).toBe(false);
  });
});

describe('a conversation fills the screen (FR-MOB-003.18)', () => {
  it('@FR-MOB-003.18 hides the tabs on a conversation or a channel opened from Mensajes', () => {
    expect(isFullScreen('/messages/direct/d1')).toBe(true);
    expect(isFullScreen('/messages/channels/c1?org=o')).toBe(true);
  });

  it('@FR-STO-001.23 hides the tabs on a store product, the cart and the confirmation, not on the store or an order', () => {
    expect(isFullScreen('/store/colegio-e2e/products/p1')).toBe(true);
    expect(isFullScreen('/store/colegio-e2e/cart')).toBe(true);
    expect(isFullScreen('/store/colegio-e2e/confirmation?ids=o1,o2')).toBe(true);
    expect(isFullScreen('/store/colegio-e2e')).toBe(false);
    expect(isFullScreen('/store/colegio-e2e/orders/o1')).toBe(false);
  });

  it('@BR-COM-006.7 the retired composer address is no longer full screen: it redirects to Mensajes', () => {
    expect(isFullScreen('/messages/new?forChild=ana&toTeacher=tomas')).toBe(false);
    expect(isFullScreen('/messages/new')).toBe(false);
  });

  it('keeps the tabs everywhere else, including a course’s Canal', () => {
    expect(isFullScreen('/messages')).toBe(false);
    expect(isFullScreen('/courses/ana/math?tab=channel&channel=c1')).toBe(false);
    expect(isFullScreen('/home')).toBe(false);
  });
});
