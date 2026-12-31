import { APIRequestContext, expect, Locator, Page } from '@playwright/test';
import { E2E_PASSWORD } from '../support/fixtures';
import { MIN_TAP_TARGET } from '../support/tap-target';

/** What the quizzes specs share. */

export async function bearer(request: APIRequestContext, email: string) {
  const login = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  return accessToken;
}

export async function signIn(page: Page, request: APIRequestContext, email: string) {
  const token = await bearer(request, email);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), token);
}

/** Deletes the quizzes a test left behind. */
export async function cleanUp(request: APIRequestContext, email: string, title: string) {
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const list = await request.get('/api/v1/quizzes', { headers, params: { search: title, pageSize: 50 } });
  for (const quiz of ((await list.json()) as { data: { id: string }[] }).data) {
    await request.delete(`/api/v1/quizzes/${quiz.id}`, { headers });
  }
}

export async function courseId(request: APIRequestContext, email: string, name: string) {
  const headers = { Authorization: `Bearer ${await bearer(request, email)}` };
  const list = await request.get('/api/v1/courses', { headers, params: { search: name, pageSize: 10 } });
  const found = ((await list.json()) as { data: { id: string; name: string }[] }).data.find((c) => c.name === name);
  expect(found, `course "${name}" not seeded`).toBeTruthy();
  return found?.id as string;
}

const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

/** `main` scrolls, not the document, so its own width is checked too. */
export const fits = async (page: Page) => {
  await noSidewaysScroll(page);
  expect(await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(0);
};

export const tappable = async (target: Locator) => {
  const box = await target.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET);
};

export const rowOf = (page: Page, title: string) => page.getByTestId('quiz-row').filter({ hasText: title });
