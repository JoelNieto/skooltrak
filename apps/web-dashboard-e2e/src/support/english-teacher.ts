import { APIRequestContext, expect, Page } from '@playwright/test';
import { data, E2E_PASSWORD } from './fixtures';

/** LOC-001-S15: what the specs of the teacher who reads in English share (`data.englishGradebook`). */
const fx = data.englishGradebook;

/** Words of these screens in Spanish; what people wrote is taken out of the text first. */
const SPANISH =
  /[¿¡]|\b(inicio|hoy|mañana|clases?|asistencia|tomar|asignaci[oó]n(es)?|entregas?|notas?|promedio|acudientes?|mensajes?|pendientes?|semana|grupos?|estudiantes?|presentes?|ausentes?|tardanzas?|excusado|permiso|sesi[oó]n(es)?|fecha|comentario|estado|guardar|cancelar|editar|eliminar|reintentar|cargando|buscar|ver|sin|de|por|la|el|con|para)\b/i;

const WRITTEN = [
  fx.organization,
  fx.school,
  fx.course.name,
  fx.group,
  fx.periods.open,
  fx.room,
  fx.assignment.title,
  fx.familyMessage,
  fx.file,
  fx.channel,
  ...fx.students.flatMap((student) => [`${student.firstName} ${student.lastName}`]),
  `${fx.guardian.firstName} ${fx.guardian.lastName}`,
  'Skooltrak',
];

export async function token(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { accessToken: string }).accessToken;
}

export async function signIn(page: Page, request: APIRequestContext): Promise<void> {
  const accessToken = await token(request, fx.teacher.email);
  await page.goto('/login');
  await page.evaluate((value) => localStorage.setItem('access_token', value), accessToken);
}

/** Everything a person or a screen reader gets from `selector`, without what people wrote. */
export async function expectEnglish(page: Page, where: string, selector = 'body'): Promise<void> {
  let text = await page.evaluate((root) => {
    const element = document.querySelector(root) as HTMLElement;
    const labels = [...element.querySelectorAll('[aria-label],[placeholder],[title],[alt]')]
      .filter((el) => el.checkVisibility())
      .flatMap((el) => ['aria-label', 'placeholder', 'title', 'alt'].map((name) => el.getAttribute(name) ?? ''));
    return [element.innerText, ...labels].join('\n');
  }, selector);
  for (const written of WRITTEN) text = text.split(written).join('');
  expect(
    text.split('\n').filter((line) => SPANISH.test(line)),
    `Spanish on ${where}`,
  ).toEqual([]);
}

/** As the reader's language changing under an open screen (the app has no switch on these pages). */
export async function switchLanguage(page: Page, language: 'es' | 'en', screen: string): Promise<void> {
  await page.evaluate(
    async ([selector, to]) => {
      const ng = (window as unknown as { ng: { getComponent(el: Element): unknown } }).ng;
      const { i18n } = ng.getComponent(document.querySelector(selector) as Element) as {
        i18n: { load(l: string): Promise<boolean>; activate(l: string): void };
      };
      await i18n.load(to);
      i18n.activate(to);
    },
    [screen, language] as const,
  );
}

/** Attendance requests, by method. */
export function attendanceTraffic(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v1/attendance')) seen.push(`${request.method()} ${path}`);
  });
  return seen;
}
