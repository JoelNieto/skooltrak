import { APIRequestContext, expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { E2E_API_PORT, E2E_MOBILE_PORT, E2E_PUSH_FILE } from '../../scripts/e2e-env';
import { E2E_PASSWORD, personas } from '../support/fixtures';

/**
 * MOB-002-S01 (server side): a guardian's phone is registered for push, and a member of staff
 * writing a direct message pushes an *Importante* notice to it, without the message text.
 * The e2e API writes pushes to a file (PUSH_SENDER=file) instead of sending them through Firebase.
 * docs/product/slices/MOB-002-S01-push-direct-message.md
 */
test.describe.configure({ mode: 'serial' });

const API = `http://localhost:${E2E_API_PORT}/api`;
const MESSAGE = 'Mañana hay reunión de padres a las 7. (MOB-002-S01)';
const token = `e2e-${Date.now()}`;
type Headers = Record<string, string>;

/** The phone signs in through Better Auth and keeps the session token (MOB-001). */
async function phoneSession(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    // The app's own origin, which the e2e API trusts (on a phone: capacitor://localhost).
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

async function webSession(request: APIRequestContext, persona: keyof typeof personas): Promise<Headers> {
  const res = await request.post(`${API}/v1/auth/login`, {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

function pushesTo(deviceToken: string): { title: string; body: string; urgency: string; data: Record<string, string> }[] {
  if (!existsSync(E2E_PUSH_FILE)) return [];
  return readFileSync(E2E_PUSH_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((p) => p.token === deviceToken);
}

test('registering a device needs a session @FR-MOB-002.2', async ({ request }) => {
  const res = await request.post(`${API}/v1/me/devices`, {
    data: { token, platform: 'ANDROID', environment: 'local' },
  });
  expect(res.status()).toBe(401);
});

test('a guardian registers the phone @FR-MOB-002.2', async ({ request }) => {
  const parent = await phoneSession(request, 'parent');
  const res = await request.post(`${API}/v1/me/devices`, {
    headers: parent,
    data: { token, platform: 'ANDROID', environment: 'local', appVersion: '1.0.0', locale: 'es-PA' },
  });
  expect(res.status()).toBe(201);
  expect(await res.json()).toMatchObject({ platform: 'ANDROID', environment: 'local' });

  // Someone else can't remove it.
  const teacher = await phoneSession(request, 'teacher');
  const other = await request.delete(`${API}/v1/me/devices/${token}`, { headers: teacher });
  expect(await other.json()).toEqual({ removed: 0 });
});

test('a direct message from staff pushes an Importante notice without the text, linking with ?org= @FR-MOB-002.4 @BR-MOB-002.4 @FR-MOB-004.2 @FR-MOB-004.3', async ({
  request,
}) => {
  const teacher = await webSession(request, 'teacher');
  const recipients = (await (
    await request.get(`${API}/v1/communication/direct/recipients`, { headers: teacher })
  ).json()) as { parents: { id: string; name: string }[] }[];
  const paula = recipients
    .flatMap((r) => r.parents)
    .find((p) => p.name.startsWith(personas.parent.firstName));
  expect(paula, 'Paula is reachable').toBeTruthy();

  const res = await request.post(`${API}/v1/communication/direct`, {
    headers: teacher,
    data: { parentUserId: paula?.id, body: MESSAGE },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const conversationId = ((await res.json()) as { id: string }).id;

  await expect.poll(() => pushesTo(token).length).toBe(1);
  const [push] = pushesTo(token);
  expect(push.urgency).toBe('IMPORTANT');
  expect(push.body).toBe(`Nuevo mensaje de ${personas.teacher.firstName} ${personas.teacher.lastName}`);
  expect(JSON.stringify(push)).not.toContain(MESSAGE);
  expect(push.data).toMatchObject({ type: 'direct', entityId: conversationId });

  // MOB-004-S01: the push carries the shared link to the conversation, with its organization.
  const parentHeaders = await phoneSession(request, 'parent');
  const [org] = (await (await request.get(`${API}/v1/me/organizations`, { headers: parentHeaders })).json()) as { id: string }[];
  expect(push.data['organizationId']).toBe(org.id);
  expect(new URL(push.data['deepLink']).pathname).toBe(`/communication/direct/${conversationId}`);
  expect(new URL(push.data['deepLink']).searchParams.get('org')).toBe(org.id);

  // The parent answering pushes nothing (staff get no push in this release).
  const parent = await phoneSession(request, 'parent');
  const reply = await request.post(`${API}/v1/communication/direct/${conversationId}/messages`, {
    headers: parent,
    data: { body: 'Gracias, ahí estaré.' },
  });
  expect(reply.ok(), await reply.text()).toBeTruthy();
  await new Promise((r) => setTimeout(r, 500));
  expect(pushesTo(token)).toHaveLength(1);
});

test('signing out removes the phone, so no more pushes reach it @FR-MOB-002.2', async ({ request }) => {
  const parent = await phoneSession(request, 'parent');
  const res = await request.delete(`${API}/v1/me/devices/${token}`, { headers: parent });
  expect(await res.json()).toEqual({ removed: 1 });
});
