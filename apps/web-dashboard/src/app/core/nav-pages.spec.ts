import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { provideI18n } from './i18n/i18n';
import { CommunicationApi } from '../communication/communication-api';
import { NotificationsBadge } from '../notifications/notifications-badge';
import { NavPages } from './nav-pages';
import Store, { CurrentSchool } from './store';

/** The *Tienda* item follows the store status held for the school (STO-001-S07 fix). */
describe('NavPages Tienda', () => {
  it('shows Tienda to a parent once the refreshed store status is OPEN', () => {
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: Auth,
          useValue: {
            user: signal({ id: 'p1' }),
            hasPermission: () => false,
            isAdmin: () => false,
            isStudent: () => false,
            isParent: () => true,
            isTeacher: () => false,
          },
        },
        { provide: CommunicationApi, useValue: { unread: { hasValue: () => false, value: () => undefined } } },
        { provide: NotificationsBadge, useValue: { unread: { hasValue: () => false, value: () => 0 } } },
      ],
    });
    const store = TestBed.inject(Store);
    const nav = TestBed.inject(NavPages);
    const labels = () => nav.sections().flatMap((s) => s.items.map((i) => i.label));

    store.currentSchool.set({ id: 's1', name: 'S', slug: 'norte', storeStatus: 'OFF' } as unknown as CurrentSchool);
    expect(labels()).not.toContain('Tienda');

    store.currentSchool.update((c) => (c ? { ...c, storeStatus: 'OPEN' } : c));
    expect(labels()).toContain('Tienda');
  });
});
