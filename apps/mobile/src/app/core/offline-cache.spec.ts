import { fingerprint, OfflineCache } from './offline-cache';

/** MOB-003-S06 (BR-MOB-003.4): the phone's copy, per user, 30 days, gone on sign-out. */
describe('OfflineCache', () => {
  const now = new Date('2026-12-03T15:00:00Z');
  const user = { id: 'u1', email: 'p@x', firstName: 'Paula', lastName: 'A', onboardingStep: 'completed', role: { name: 'PARENT' } };

  beforeEach(() => localStorage.clear());

  it('keeps entries per user: another user on the phone reads nothing', () => {
    const cache = new OfflineCache();
    cache.setUser('u1');
    cache.save('/api/v1/communication/direct', [{ id: 'd1' }], now);
    expect(cache.read('/api/v1/communication/direct', now)).toEqual({ savedAt: now.toISOString(), body: [{ id: 'd1' }] });
    cache.setUser('u2');
    expect(cache.read('/api/v1/communication/direct', now)).toBeNull();
    cache.setUser(null);
    cache.save('/api/v1/notifications', {}, now);
    expect(Object.keys(localStorage)).toHaveLength(1);
  });

  it('keeps entries per organization, and the schools list per user', () => {
    const cache = new OfflineCache();
    cache.setUser('u1');
    cache.setOrganization('org-1');
    cache.save('/api/v1/home/parent/children', ['ana'], now);
    cache.save('/api/v1/me/organizations', ['both'], now, true);
    cache.setOrganization('org-2');
    expect(cache.read('/api/v1/home/parent/children', now)).toBeNull();
    expect(cache.read('/api/v1/me/organizations', now, true)?.body).toEqual(['both']);
    cache.setOrganization('org-1');
    expect(cache.read('/api/v1/home/parent/children', now)?.body).toEqual(['ana']);
  });

  it('drops what is older than 30 days', () => {
    const cache = new OfflineCache();
    cache.setUser('u1');
    cache.save('/old', 1, new Date('2026-10-01T00:00:00Z'));
    cache.save('/new', 2, new Date('2026-11-30T00:00:00Z'));
    expect(cache.read('/old', now)).toBeNull();
    cache.prune(now);
    expect(Object.keys(localStorage).map((k) => k.replace('skooltrak.offline.u1.none.', ''))).toEqual(['/new']);
  });

  it('opens a session offline only with the same token, and keeps only its fingerprint', () => {
    const cache = new OfflineCache();
    cache.saveSession('secret-token', user as never, now);
    expect(cache.readSession('secret-token', now)?.id).toBe('u1');
    expect(cache.readSession('other-token', now)).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain('secret-token');
    expect(fingerprint('secret-token')).toBe(fingerprint('secret-token'));
  });

  it('forgets everything on sign-out, and nothing else', () => {
    localStorage.setItem('skooltrak.home.selection.u1', 'ana');
    const cache = new OfflineCache();
    cache.setUser('u1');
    cache.save('/a', 1, now);
    cache.saveSession('t', user as never, now);
    cache.clear();
    expect(Object.keys(localStorage)).toEqual(['skooltrak.home.selection.u1']);
    expect(cache.read('/a', now)).toBeNull();
  });
});
