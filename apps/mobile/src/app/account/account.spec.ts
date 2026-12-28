import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MySchools } from '../core/my-schools';
import { Push } from '../core/push';
import { Session } from '../core/session';
import { Account } from './account';

describe('Mi cuenta (FR-MOB-003.21)', () => {
  async function render(canSwitch: boolean): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [Account],
      providers: [
        provideRouter([]),
        { provide: Session, useValue: { user: signal({ id: 'u1', firstName: 'Paula', lastName: 'Ríos', email: 'paula@example.com' }) } },
        { provide: MySchools, useValue: { active: signal({ id: 'a', name: 'Colegio A' }), canSwitch: signal(canSwitch) } },
        { provide: Push, useValue: { status: signal('unsupported') } },
      ],
    });
    const fixture = TestBed.createComponent(Account);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('@FR-MOB-003.21 shows the account, sign-out and deletion, without the list of screens', async () => {
    const el = await render(false);
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Mi cuenta');
    expect(el.querySelector('h2')).toBeNull();
    expect(el.querySelector('nav')).toBeNull();
    for (const text of ['Paula Ríos', 'paula@example.com', 'Colegio A', 'Cerrar sesión']) expect(el.textContent).toContain(text);
    expect(el.querySelector('[data-testid="delete-account-link"]')?.textContent?.trim()).toBe('Eliminar mi cuenta');
    expect(el.querySelector('a[href="/schools"]')).toBeNull();
  });

  it('@FR-MOB-001.6 offers "Cambiar" with several schools', async () => {
    const el = await render(true);
    expect(el.querySelector('a[href="/schools"]')?.textContent?.trim()).toBe('Cambiar');
  });
});
