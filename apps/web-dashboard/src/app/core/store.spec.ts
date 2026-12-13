import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import Store, { CurrentSchool } from './store';

const school = (id: string) => ({ id, name: id, organizationId: 'org' }) as unknown as CurrentSchool;

describe('Store', () => {
  let service: Store;
  const user = signal<{ id: string } | null>(null);

  beforeEach(() => {
    user.set(null);
    TestBed.configureTestingModule({
      providers: [{ provide: Auth, useValue: { user } }],
    });
    service = TestBed.inject(Store);
    TestBed.tick();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('keeps the school while the same user stays signed in, even when the user reloads', () => {
    user.set({ id: 'u1' });
    TestBed.tick();
    service.currentSchool.set(school('s1'));
    user.set({ id: 'u1' });
    TestBed.tick();
    expect(service.currentSchool()?.id).toBe('s1');
  });

  it('logout clears the school', () => {
    user.set({ id: 'u1' });
    TestBed.tick();
    service.currentSchool.set(school('s1'));
    user.set(null);
    TestBed.tick();
    expect(service.currentSchool()).toBeNull();
  });

  it('signing in as another user clears the previous user school', () => {
    user.set({ id: 'u1' });
    TestBed.tick();
    service.currentSchool.set(school('s1'));
    user.set({ id: 'u2' });
    TestBed.tick();
    expect(service.currentSchool()).toBeNull();
  });
});
