import { APIRequestContext, expect } from '@playwright/test';
import { E2E_PASSWORD, personas } from './fixtures';

/**
 * Removes the grade columns a spec made, and checks that they are gone. A published one isn't deleted by anyone
 * (ASM-001 BR .9), so an admin of its organization unpublishes it first. `api` is where the API answers.
 */
export async function removeColumns(
  request: APIRequestContext,
  ids: (string | undefined)[],
  { admin = personas.admin.email as string, api = '/api' } = {},
) {
  const login = await request.post(`${api}/v1/auth/login`, { data: { email: admin, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  for (const id of ids) {
    if (!id) continue;
    const found = await request.get(`${api}/v1/grades/${id}`, { headers });
    expect(found.ok(), await found.text()).toBeTruthy();
    if (((await found.json()) as { published: boolean }).published) {
      const unpublished = await request.patch(`${api}/v1/grades`, { headers, data: { id, published: false } });
      expect(unpublished.ok(), await unpublished.text()).toBeTruthy();
    }
    const deleted = await request.delete(`${api}/v1/grades/${id}`, { headers });
    expect(deleted.ok(), await deleted.text()).toBeTruthy();
  }
}
