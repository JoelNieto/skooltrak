// The real plugin's web build imports the Firebase JS SDK, which the app doesn't ship.
vi.mock('@capacitor-firebase/messaging', () => ({ FirebaseMessaging: {} }));

import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { apiInterceptor } from './api.interceptor';
import { MySchools } from './my-schools';
import { Push, PUSH_PLUGIN, PushPlugin } from './push';
import { Session } from './session';

type Listener = (e: never) => void;

class FakePlugin implements PushPlugin {
  receive = 'prompt';
  afterRequest = 'granted';
  token = 'fcm-1';
  readonly listeners = new Map<string, Listener>();
  deleted = 0;
  checkPermissions = vi.fn(async () => ({ receive: this.receive }));
  requestPermissions = vi.fn(async () => ({ receive: (this.receive = this.afterRequest) }));
  getToken = vi.fn(async () => ({ token: this.token }));
  deleteToken = vi.fn(async () => {
    this.deleted++;
  });
  addListener = vi.fn(async (event: string, fn: Listener) => {
    this.listeners.set(event, fn);
    return { remove: async () => undefined };
  }) as unknown as PushPlugin['addListener'];
  fire(event: string, payload: unknown): void {
    (this.listeners.get(event) as (e: unknown) => void)(payload);
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Push (MOB-002-S01)', () => {
  let plugin: FakePlugin;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  let chooseOrganization: ReturnType<typeof vi.fn>;
  let beforeSignOut: (() => Promise<void>)[];

  function setup(withPlugin = true): Push {
    plugin = new FakePlugin();
    navigate = vi.fn().mockResolvedValue(true);
    chooseOrganization = vi.fn().mockResolvedValue(true);
    beforeSignOut = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: PUSH_PLUGIN, useValue: withPlugin ? plugin : null },
        { provide: Router, useValue: { navigate } },
        {
          provide: Session,
          useValue: {
            user: signal({ id: 'parent-1' }),
            status: signal('signed-in'),
            access: signal('family'),
            ready: async () => undefined,
            onBeforeSignOut: (hook: () => Promise<void>) => beforeSignOut.push(hook),
          },
        },
        { provide: MySchools, useValue: { chooseOrganization, restore: vi.fn().mockResolvedValue(true) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(Push);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('does nothing in a browser build', async () => {
    const push = setup(false);
    await push.start();
    expect(push.status()).toBe('unsupported');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@FR-MOB-002.1 explains before asking, the first time only', async () => {
    const push = setup();
    await push.start();
    expect(navigate).toHaveBeenCalledWith(['/notifications-intro']);
    expect(plugin.requestPermissions).not.toHaveBeenCalled();

    push.later();
    navigate.mockClear();
    await push.start();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('@FR-MOB-002.1 @FR-MOB-002.2 turning notifications on registers this phone', async () => {
    const push = setup();
    const enabling = push.enable();
    await flush();
    const req = http.expectOne('/api/v1/me/devices');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ token: 'fcm-1', platform: 'ANDROID', environment: 'local' });
    req.flush({});
    await expect(enabling).resolves.toBe('granted');
  });

  it('@FR-MOB-002.1 refusing leaves the app working and records the status', async () => {
    const push = setup();
    plugin.afterRequest = 'denied';
    await expect(push.enable()).resolves.toBe('denied');
    expect(push.status()).toBe('denied');
  });

  it('@FR-MOB-002.2 registers on start when allowed, and again when FCM refreshes the token', async () => {
    const push = setup();
    plugin.receive = 'granted';
    const starting = push.start();
    await flush();
    http.expectOne('/api/v1/me/devices').flush({});
    await starting;

    plugin.fire('tokenReceived', { token: 'fcm-2' });
    await flush();
    expect(http.expectOne('/api/v1/me/devices').request.body.token).toBe('fcm-2');
  });

  it('@FR-MOB-002.2 signing out removes this phone and its FCM token', async () => {
    const push = setup();
    plugin.receive = 'granted';
    const starting = push.start();
    await flush();
    http.expectOne('/api/v1/me/devices').flush({});
    await starting;

    const leaving = Promise.all(beforeSignOut.map((hook) => hook()));
    await flush();
    const del = http.expectOne('/api/v1/me/devices/fcm-1');
    expect(del.request.method).toBe('DELETE');
    del.flush({ removed: 1 });
    await leaving;
    expect(plugin.deleted).toBe(1);
  });

  it('@FR-MOB-002.6 @FR-MOB-004.3 a tap opens the conversation in its organization', async () => {
    const push = setup();
    await push.listen();
    plugin.fire('notificationActionPerformed', {
      notification: { data: { deepLink: 'https://app.skooltrak.com/communication/direct/d1?org=o2' } },
    });
    await flush();
    await flush();
    expect(chooseOrganization).toHaveBeenCalledWith('o2');
    expect(navigate).toHaveBeenCalledWith(['/messages/direct', 'd1']);
  });

  it('opens nothing when the guardian has no school in that organization', async () => {
    const push = setup();
    chooseOrganization.mockResolvedValue(false);
    await push.open({ deepLink: '/communication/direct/d1?org=other' });
    expect(navigate).not.toHaveBeenCalled();
  });
});
