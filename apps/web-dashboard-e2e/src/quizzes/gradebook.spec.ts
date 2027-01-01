import { expect, Page, test } from '@playwright/test';
import { data } from '../support/fixtures';
import { database, fits, signIn, tappable } from './quiz-helpers';
import { close, grade, handIn, headersOf, makeQuiz, makeSchool, removeSchools, STUDENTS } from './quiz-school';

/**
 * ACA-004-S07 — a quiz's scores to the gradebook.
 * docs/product/slices/ACA-004-S07-gradebook.md
 *
 * Each test makes a school of its own (see `quiz-school.ts`) and removes it. A closing time must be in the future when it is saved, so the test closes the group in the e2e database.
 */
const TEXTS = {
  es: {
    settings: 'Cuenta para la nota',
    category: /^Categoría/,
    period: /^Periodo/,
    saveSettings: 'Guardar configuración',
    settingsSaved: 'Configuración de la nota guardada',
    publish: 'Publicar resultados',
    published: 'Resultados publicados',
    ready: 'Se enviarían 2 notas.',
    send: 'Enviar al libro de calificaciones',
    newColumn: (title: string) => `Nueva columna en borrador: «${title}»`,
    scale: 'Escala de 1.0 a 5.0',
    sendTwo: 'Enviar 2 notas',
    sendOne: 'Enviar 1 nota',
    sent: 'Notas enviadas al libro de calificaciones',
    upToDate: 'Las notas están al día',
    view: 'Ver en el libro de calificaciones',
    notTaken: '1 estudiante no lo presentó: no se envía nada para esa persona.',
    draft: 'Borrador',
    viewQuiz: (title: string) => `Ver el quiz ${title}`,
    oneChange: '1 cambiaría',
    sendAgain: 'Enviar de nuevo',
    change: 'Ahora: 3.8. Pasa a: 4.6',
    reason: /^Motivo del cambio/,
    needsReason: 'Escribe el motivo del cambio, entre 3 y 300 caracteres',
  },
  en: {
    settings: 'Counts toward the grade',
    category: /^Category/,
    period: /^Period/,
    saveSettings: 'Save settings',
    settingsSaved: 'Grade settings saved',
    publish: 'Publish results',
    published: 'Results published',
    ready: '2 grades would be sent.',
    send: 'Send to the gradebook',
    newColumn: (title: string) => `New draft column: “${title}”`,
    scale: 'Scale from 1.0 to 5.0',
    sendTwo: 'Send 2 grades',
    sendOne: 'Send 1 grade',
    sent: 'Grades sent to the gradebook',
    upToDate: 'The grades are up to date',
    view: 'View in the gradebook',
    notTaken: '1 student didn’t take it: nothing is sent for them.',
    draft: 'Draft',
    viewQuiz: (title: string) => `See the quiz ${title}`,
    oneChange: '1 would change',
    sendAgain: 'Send again',
    change: 'Now: 3.8. Changes to: 4.6',
    reason: /^Reason for the change/,
    needsReason: 'Give the reason for the change, between 3 and 300 characters',
  },
} as const;

const column = (quizId: string) => database((prisma) => prisma.grade.findUniqueOrThrow({ where: { quizId } }));

/** The cells of the column in the gradebook, which are typed into while the period takes grades. */
async function expectCells(page: Page, title: string, values: string[]) {
  for (const [i, firstName] of STUDENTS.entries()) {
    await expect(page.getByRole('textbox', { name: `${firstName} Notas, ${title}` })).toHaveValue(values[i]);
  }
}

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const phone = width === 390;

    test.describe(`quiz scores to the gradebook, ${language} at ${width}px`, () => {
      const tag = () => test.info().testId;

      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await removeSchools(tag());
      });
      test.afterEach(async () => removeSchools(tag()));

      test('marks a quiz, sends its scores as a draft column and sends a changed one again @FR-ACA-004.18 @FR-ACA-004.19', async ({
        page,
        request,
      }) => {
        test.setTimeout(90_000);
        const title = `Fracciones ${language} ${width}`;
        const school = await makeSchool(language, tag());
        const id = await makeQuiz(request, school, title);
        const [ana, beto] = school.students;
        await handIn(request, ana, id, 'La mitad');
        await handIn(request, beto, id, 'No sé');
        await grade(request, school, id, 'Ana', 4);
        await grade(request, school, id, 'Beto', 0);
        await close(id);

        // Programación: the quiz counts, in the only category and the period of its closing date.
        await signIn(page, request, school.teacher);
        await page.goto(`/quizzes/${id}?tab=schedule`);
        const settings = page.getByTestId('quiz-grade-settings');
        const counts = settings.getByRole('checkbox', { name: t.settings });
        await counts.check();
        await expect(settings.getByRole('combobox', { name: t.category }).locator('option:checked')).toHaveText(
          'Pruebas',
        );
        await expect(settings.getByRole('combobox', { name: t.period }).locator('option:checked')).toHaveText(
          data.period.name,
        );
        const saveSettings = settings.getByRole('button', { name: t.saveSettings });
        if (phone) {
          await fits(page);
          await tappable(saveSettings);
          await tappable(settings.getByRole('combobox', { name: t.period }));
        }
        await saveSettings.click();
        await expect(page.getByText(t.settingsSaved).last()).toBeVisible();

        // Resultados: publish, then send.
        await page.goto(`/quizzes/${id}?tab=results`);
        const publishing = page.getByTestId('results-publishing');
        await publishing.getByRole('button', { name: t.publish, exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: t.publish, exact: true }).click();
        await expect(publishing.getByRole('heading', { name: t.published })).toBeVisible();
        const card = page.getByTestId('results-gradebook');
        await expect(card).toContainText(t.ready);
        const send = card.getByRole('link', { name: t.send });
        if (phone) {
          await fits(page);
          await tappable(send);
        }
        await send.click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}/gradebook$`));
        const destination = page.getByTestId('gradebook-destination');
        await expect(destination).toContainText(t.newColumn(title));
        await expect(destination).toContainText(t.scale);
        const rows = page.getByTestId('quiz-gradebook-row');
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0)).toContainText('14 / 20');
        await expect(rows.nth(0)).toContainText('3.8');
        await expect(rows.nth(1)).toContainText('10 / 20');
        await expect(rows.nth(1)).toContainText('3.0');
        await expect(page.getByTestId('gradebook-left-out')).toContainText(t.notTaken);
        const sendTwo = page.getByRole('button', { name: t.sendTwo });
        if (phone) {
          await fits(page);
          await tappable(sendTwo);
          await tappable(rows.nth(0).locator('label'));
        }
        await sendTwo.click();
        await expect(page.getByText(t.sent).last()).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}\\?tab=results`));
        await expect(card).toContainText(t.upToDate);
        await expect(card).toContainText(t.draft);

        // The gradebook: a draft column, with the student who didn't take it left empty.
        await card.getByRole('link', { name: t.view }).click();
        await expect(page).toHaveURL(/\/teacher\/gradebook\?course=.+&period=.+/);
        const header = page.getByRole('columnheader', { name: new RegExp(title) });
        await expect(header).toContainText(t.draft);
        await expect(header.getByRole('link', { name: t.viewQuiz(title) })).toBeVisible();
        await expectCells(page, title, ['3.8', '3', '']);
        if (phone) await fits(page);

        // Published there; then a score changes in the quiz.
        const { id: gradeId } = await column(id);
        const headers = await headersOf(request, school.teacher);
        const publish = await request.post(`/api/v1/gradebook/${school.courseId}/publish`, {
          headers,
          data: { gradeIds: [gradeId] },
        });
        expect(publish.ok()).toBeTruthy();
        await grade(request, school, id, 'Ana', 8, 'Faltaba un paso');

        await page.goto(`/quizzes/${id}?tab=results`);
        await expect(card).toContainText(t.oneChange);
        await card.getByRole('link', { name: t.sendAgain }).click();
        await expect(rows).toHaveCount(1);
        await expect(rows).toContainText(t.change);
        const box = rows.getByRole('checkbox');
        await expect(box).not.toBeChecked();
        await box.check();
        const sendOne = page.getByRole('button', { name: t.sendOne });
        await sendOne.click();
        await expect(page.getByText(t.needsReason)).toBeVisible();
        await page.getByRole('textbox', { name: t.reason }).fill('Se volvió a revisar');
        if (phone) {
          await fits(page);
          await tappable(sendOne);
        }
        await sendOne.click();
        await expect(page.getByText(t.sent).last()).toBeVisible();
        await expect(card).toContainText(t.upToDate);
        await card.getByRole('link', { name: t.view }).click();
        await expectCells(page, title, ['4.6', '3', '']);
      });
    });
  }
}
