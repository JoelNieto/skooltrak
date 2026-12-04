import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { Subject } from 'rxjs';
import { AccountDeletion, deletionDate } from './account-deletion';
import { noPendingDeletionGuard } from './guards';
import { Session } from './session';

const PATH = '/api/v1/me/account-deletion-request';
const pending = { requestedAt: '2026-12-03T15:00:00.000Z', dueAt: '2027-01-02T15:00:00.000Z' };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('AccountDeletion (MOB-001-S04)', () => {
  let http: HttpTestingController;
  let signedOut: Subject<void>;
  let endedOnServer: ReturnType<typeof vi.fn>;

  function setup(): AccountDeletion {
    signedOut = new Subject<void>();
    endedOnServer = vi.fn(async () => undefined);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Session, useValue: { signedOut, endedOnServer } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.inject(AccountDeletion);
  }

  afterEach(() => http.verify());

  it('@FR-MOB-001.11 records the request, then forgets the session the server already ended', async () => {
    const deletion = setup();
    const requesting = deletion.request();
    const req = http.expectOne(PATH);
    expect(req.request.method).toBe('POST');
    req.flush(pending);
    await expect(requesting).resolves.toEqual(pending);
    expect(endedOnServer).toHaveBeenCalledTimes(1);
  });

  it('@FR-MOB-001.11 keeps the session when the request fails', async () => {
    const deletion = setup();
    const requesting = deletion.request();
    http.expectOne(PATH).flush('no', { status: 0, statusText: 'offline' });
    await expect(requesting).rejects.toBeTruthy();
    expect(endedOnServer).not.toHaveBeenCalled();
  });

  it('@BR-MOB-001.9 asks once per session, and again after signing out', async () => {
    const deletion = setup();
    const first = deletion.pending();
    http.expectOne(PATH).flush(pending);
    await expect(first).resolves.toEqual(pending);
    await expect(deletion.pending()).resolves.toEqual(pending);
    http.expectNone(PATH);

    signedOut.next();
    const again = deletion.pending();
    http.expectOne(PATH).flush(null);
    await expect(again).resolves.toBeNull();
  });

  it('@BR-MOB-001.9 offline, the app opens as usual and asks again next time', async () => {
    const deletion = setup();
    const first = deletion.pending();
    http.expectOne(PATH).flush('no', { status: 0, statusText: 'offline' });
    await expect(first).resolves.toBeNull();
    void deletion.pending();
    http.expectOne(PATH).flush(null);
  });

  it('@BR-MOB-001.9 keeping the account cancels the request; the app then opens as usual', async () => {
    const deletion = setup();
    void deletion.pending();
    http.expectOne(PATH).flush(pending);
    const keeping = deletion.keep();
    const req = http.expectOne(PATH);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await keeping;
    await expect(deletion.pending()).resolves.toBeNull();
  });

  it('@BR-MOB-001.9 the guard leads to Conservar mi cuenta while a request is pending', async () => {
    setup();
    const run = () => TestBed.runInInjectionContext(() => noPendingDeletionGuard({} as never, {} as never)) as Promise<unknown>;
    const guarded = run();
    await flush();
    http.expectOne(PATH).flush(pending);
    const result = await guarded;
    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/keep-account');

    signedOut.next();
    const clear = run();
    await flush();
    http.expectOne(PATH).flush(null);
    await expect(clear).resolves.toBe(true);
  });

  it('writes the date in Spanish', () => {
    expect(deletionDate('2027-01-02T15:00:00.000Z')).toBe('2 de enero de 2027');
  });
});
