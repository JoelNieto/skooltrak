import { PrismaClient } from '@generated/prisma';
import { APIRequestContext, expect, Locator, Page } from '@playwright/test';
import { PrismaPg } from '@prisma/adapter-pg';
import { e2eDatabaseUrl } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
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

export type Language = 'es' | 'en';

const english = data.englishStudent;

/** Who takes and writes the quizzes of each language, and where. */
export const PEOPLE: Record<Language, { student: string; teacher: string; course: string; group: string }> = {
  es: {
    student: personas.student.email,
    teacher: personas.teacher.email,
    course: data.courses.teacherOwn.name,
    group: data.classGroups.related,
  },
  en: { student: english.email, teacher: english.teacher.email, course: english.course.name, group: english.group },
};

export const choices = (...texts: string[]) => texts.map((option, i) => ({ option, isCorrect: i === 0 }));

/** One question of each type. */
export const QUESTIONS = [
  { type: 'SINGLE_CHOICE', question: '<p>¿Cuánto es 1 + 1?</p>', points: 1, options: choices('Dos', 'Tres') },
  { type: 'MULTIPLE_CHOICE', question: '<p>¿Cuáles son pares?</p>', points: 2, options: choices('Cuatro', 'Cinco') },
  { type: 'TRUE_FALSE', question: '<p>El cero es par.</p>', points: 1, options: choices('TRUE', 'FALSE') },
  { type: 'TEXT', question: '<p>Explica por qué.</p>', points: 1, options: [] },
];

export interface Wanted {
  title: string;
  opensAt?: string;
  oneAtATime?: boolean;
  timeLimitMinutes?: number | null;
  questions?: typeof QUESTIONS;
  /** Other groups of the course to schedule it for, besides the student's. */
  alsoFor?: string[];
}

/** Writes a quiz and schedules it for the student's group, as the teacher. Returns its id. */
export async function scheduledQuiz(
  request: APIRequestContext,
  language: Language,
  {
    title,
    opensAt = '2020-01-12T08:00',
    oneAtATime = false,
    timeLimitMinutes = 30,
    questions = QUESTIONS,
    alsoFor = [],
  }: Wanted,
) {
  const { teacher, course, group } = PEOPLE[language];
  const id = await courseId(request, teacher, course);
  const headers = { Authorization: `Bearer ${await bearer(request, teacher)}` };
  const created = await request.post('/api/v1/quizzes', {
    headers,
    data: { title, courseId: id, questions, oneAtATime, timeLimitMinutes },
  });
  expect(created.ok()).toBeTruthy();
  const quiz = (await created.json()) as { id: string; groups: { id: string; name: string }[] };
  const scheduled = await request.put(`/api/v1/quizzes/${quiz.id}/schedules`, {
    headers,
    data: {
      classGroupIds: [group, ...alsoFor].map((name) => quiz.groups.find((each) => each.name === name)?.id),
      opensAt,
      closesAt: '2099-01-12T09:00',
    },
  });
  expect(scheduled.ok()).toBeTruthy();
  return quiz.id;
}

export async function database<T>(run: (prisma: PrismaClient) => Promise<T>): Promise<T> {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: e2eDatabaseUrl() }) });
  try {
    return await run(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

/** Removes the quizzes of a test, their attempts first. */
export async function remove(request: APIRequestContext, language: Language, title: string) {
  await database((prisma) => prisma.quizAttempt.deleteMany({ where: { quiz: { title: { startsWith: title } } } }));
  await cleanUp(request, PEOPLE[language].teacher, title);
}
