import { generateKeyPairSync } from 'crypto';
import { fcmAccountFromEnv, fcmMessage, FcmPushSender, isInvalidToken } from './fcm-push.sender';
import { PushMessage } from './push.types';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  project_id: 'skooltrak-test',
  client_email: 'push@skooltrak-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};
const message: PushMessage = {
  title: 'Colegio E2E',
  body: 'Nuevo mensaje de Tomás Docente',
  urgency: 'IMPORTANT',
  data: { type: 'direct', entityId: 'conv-1', organizationId: 'org-1' },
};

const json = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as unknown as Response;

describe('FcmPushSender', () => {
  it('gets an OAuth token once and sends one FCM v1 request per device', async () => {
    const fetchFn = jest.fn(async (url: string, init?: RequestInit) =>
      url.includes('oauth2') || !init ? json(200, { access_token: 'at', expires_in: 3600 }) : json(200, { name: 'm' }),
    );
    const sender = new FcmPushSender(account, fetchFn as never);
    const results = await sender.send(['a', 'b'], message);
    await sender.send(['c'], message);

    expect(results).toEqual([
      { token: 'a', outcome: 'sent' },
      { token: 'b', outcome: 'sent' },
    ]);
    expect(fetchFn.mock.calls.filter(([url]) => url.includes('oauth2'))).toHaveLength(1);
    const call = fetchFn.mock.calls.find(([u]) => u.includes('fcm.googleapis.com'));
    if (!call) throw new Error('an FCM request was sent');
    const [url, init] = call;
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/skooltrak-test/messages:send');
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer at' });
  });

  it('reports dead tokens as invalid and other errors as failed', async () => {
    const fetchFn = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('oauth2')) return json(200, { access_token: 'at', expires_in: 3600 });
      const token = JSON.parse(String(init?.body)).message.token;
      return token === 'dead'
        ? json(404, { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } })
        : json(503, { error: { status: 'UNAVAILABLE' } });
    });
    const results = await new FcmPushSender(account, fetchFn as never).send(['dead', 'busy'], message);
    expect(results).toEqual([
      { token: 'dead', outcome: 'invalid' },
      { token: 'busy', outcome: 'failed' },
    ]);
  });
});

describe('fcmMessage (FR-MOB-002.4)', () => {
  it('sends Importante with high priority', () => {
    const m = fcmMessage('t', message);
    expect(m.android.priority).toBe('HIGH');
    expect(m.apns.headers['apns-priority']).toBe('10');
    expect(m.apns.payload.aps['interruption-level']).toBe('active');
    expect(m.data).toEqual({ ...message.data, urgency: 'IMPORTANT' });
  });

  it('makes Emergencia time-sensitive on iOS', () => {
    expect(fcmMessage('t', { ...message, urgency: 'EMERGENCY' }).apns.payload.aps['interruption-level']).toBe(
      'time-sensitive',
    );
  });

  it('sends Rutina with normal priority', () => {
    const m = fcmMessage('t', { ...message, urgency: 'ROUTINE' });
    expect(m.android.priority).toBe('NORMAL');
    expect(m.apns.headers['apns-priority']).toBe('5');
  });
});

describe('isInvalidToken / fcmAccountFromEnv', () => {
  it('treats UNREGISTERED and malformed tokens as dead', () => {
    expect(isInvalidToken(404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } })).toBe(true);
    expect(isInvalidToken(400, { error: { status: 'INVALID_ARGUMENT' } })).toBe(true);
    expect(isInvalidToken(500, { error: { status: 'INTERNAL' } })).toBe(false);
  });

  it('reads the key as JSON or base64, and is null when unset', () => {
    const raw = JSON.stringify(account);
    expect(fcmAccountFromEnv(raw)?.project_id).toBe('skooltrak-test');
    expect(fcmAccountFromEnv(Buffer.from(raw).toString('base64'))?.client_email).toBe(account.client_email);
    expect(fcmAccountFromEnv(undefined)).toBeNull();
    expect(() => fcmAccountFromEnv('{"project_id":"x"}')).toThrow(/missing/);
  });
});
