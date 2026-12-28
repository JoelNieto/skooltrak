import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { Connectivity } from './connectivity';
import { OfflineCache } from './offline-cache';
import { keepNewest, offlineInterceptor, readableOffline } from './offline.interceptor';

/** MOB-003-S06 (FR-MOB-003.11): what is kept, and what is shown without a connection. */
describe('offlineInterceptor', () => {
  let http: HttpClient;
  let ctl: HttpTestingController;
  let cache: OfflineCache;
  let connectivity: Connectivity;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([offlineInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    ctl = TestBed.inject(HttpTestingController);
    cache = TestBed.inject(OfflineCache);
    connectivity = TestBed.inject(Connectivity);
    cache.setUser('u1');
  });
  afterEach(() => ctl.verify());

  const noConnection = (url: string) =>
    ctl.expectOne((r) => r.url === url).error(new ProgressEvent('error'), { status: 0 });

  it('keeps the screens’ reads, and only those', () => {
    for (const url of [
      '/api/v1/home/parent/children',
      '/api/v1/home/parent/child/S1',
      '/api/v1/home/parent/child/S1/courses/C1',
      '/api/v1/groups-schedules/mine',
      '/api/v1/communication/direct',
      '/api/v1/communication/direct/d1',
      '/api/v1/communication/channels/c1',
      '/api/v1/notifications',
    ]) {
      expect(readableOffline(url), url).toBe(true);
    }
    for (const url of [
      '/api/v1/home/parent/child/S1/account',
      '/api/v1/communication/direct/teachers',
      '/api/v1/auth/me',
      '/api/v1/parent/finances',
    ]) {
      expect(readableOffline(url), url).toBe(false);
    }
  });

  it('@FR-STO-001.23 keeps the store’s reads and the guardian’s orders, never the back office or the cart', () => {
    for (const url of [
      '/api/v1/store/public/schools',
      '/api/v1/store/public/schools/by-slug/colegio-e2e',
      '/api/v1/store/public/categories',
      '/api/v1/store/public/products',
      '/api/v1/store/public/products/p1',
      '/api/v1/store/orders',
      '/api/v1/store/orders/o1',
    ]) {
      expect(readableOffline(url), url).toBe(true);
    }
    for (const url of [
      '/api/v1/store/admin/orders',
      '/api/v1/store/manage/schools',
      '/api/v1/store/cart',
      '/api/v1/store/checkout/options',
      '/api/v1/store/orders/o1/cancel',
    ]) {
      expect(readableOffline(url), url).toBe(false);
    }
  });

  it('@FR-STO-001.19 serves an order opened earlier, with its pickup code, without a connection', async () => {
    const first = firstValueFrom(http.get('/api/v1/store/orders/o4'));
    ctl.expectOne('/api/v1/store/orders/o4').flush({ id: 'o4', pickupCode: '2290' });
    await first;
    const offline = firstValueFrom(http.get('/api/v1/store/orders/o4'));
    noConnection('/api/v1/store/orders/o4');
    expect(await offline).toEqual({ id: 'o4', pickupCode: '2290' });
  });

  it('@FR-MOB-003.11 shows the kept copy without a connection, and says how old it is', async () => {
    const first = firstValueFrom(http.get('/api/v1/groups-schedules/mine', { params: { studentId: 'S1' } }));
    ctl.expectOne((r) => r.url === '/api/v1/groups-schedules/mine').flush({ slots: [1] });
    await first;

    const offline = firstValueFrom(http.get('/api/v1/groups-schedules/mine', { params: { studentId: 'S1' } }));
    noConnection('/api/v1/groups-schedules/mine');
    expect(await offline).toEqual({ slots: [1] });
    expect(connectivity.offline()).toBe(true);
    expect(connectivity.savedAt()).not.toBeNull();

    // Another child was never loaded: the screen shows its error.
    const other = firstValueFrom(http.get('/api/v1/groups-schedules/mine', { params: { studentId: 'S2' } }));
    noConnection('/api/v1/groups-schedules/mine');
    await expect(other).rejects.toMatchObject({ status: 0 });

    // Back: a fresh answer clears the banner.
    const back = firstValueFrom(http.get('/api/v1/notifications'));
    ctl.expectOne('/api/v1/notifications').flush({ notifications: [], unread: 0 });
    await back;
    expect(connectivity.offline()).toBe(false);
    expect(connectivity.savedAt()).toBeNull();
  });

  it('keeps the newest 50 messages of a conversation', async () => {
    const messages = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, createdAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() }));
    const loaded = firstValueFrom(http.get('/api/v1/communication/direct/d1'));
    ctl.expectOne('/api/v1/communication/direct/d1').flush({ id: 'd1', messages });
    expect(((await loaded) as { messages: unknown[] }).messages).toHaveLength(60);
    const kept = cache.read<{ messages: { id: string }[] }>('/api/v1/communication/direct/d1');
    expect(kept?.body.messages.map((m) => m.id)).toEqual(messages.slice(10).map((m) => m.id));
  });

  it('@FR-ACA-003.7 keeps a conversation’s and a channel’s mentions as the server returned them, and serves them offline', async () => {
    const mention = { key: 'MAT7-12', assignmentId: 'A1', title: 'Guía 4', courseName: 'Mate', courseId: 'C1', studentId: 'S1' };
    const direct = { id: 'd1', messages: [{ id: 'm1', body: 'MAT7-12', createdAt: '2026-12-01T10:00:00Z', mentions: [mention] }] };
    const channel = { id: 'c1', posts: [{ id: 'p1', body: 'MAT7-12', createdAt: '2026-12-01T10:00:00Z', mentions: [mention] }] };
    for (const [url, body] of [
      ['/api/v1/communication/direct/d1', direct],
      ['/api/v1/communication/channels/c1', channel],
    ] as const) {
      const loaded = firstValueFrom(http.get(url));
      ctl.expectOne(url).flush(body);
      await loaded;
      expect(cache.read(url)?.body).toEqual(body);
      const offline = firstValueFrom(http.get(url));
      noConnection(url);
      expect(await offline).toEqual(body);
    }
  });

  it('never keeps a write, and a failed write still fails (nothing is queued)', async () => {
    const send = firstValueFrom(http.post('/api/v1/communication/direct/d1/messages', { body: 'hola' }));
    noConnection('/api/v1/communication/direct/d1/messages');
    await expect(send).rejects.toMatchObject({ status: 0 });
    expect(connectivity.offline()).toBe(true);
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('keepNewest keeps the order it was given', () => {
    const items = [
      { id: 'c', createdAt: '2026-01-03' },
      { id: 'b', createdAt: '2026-01-02' },
      { id: 'a', createdAt: '2026-01-01' },
    ];
    expect(keepNewest(items, 2).map((i) => i.id)).toEqual(['c', 'b']);
    expect(keepNewest([...items].reverse(), 2).map((i) => i.id)).toEqual(['b', 'c']);
  });
});
