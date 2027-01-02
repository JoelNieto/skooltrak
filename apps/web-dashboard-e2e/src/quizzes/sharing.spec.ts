import { expect, Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { database, fits, Language, rowOf, signIn, tappable } from './quiz-helpers';
import { makeQuiz, makeSchool, removeSchools, School } from './quiz-school';

/**
 * ACA-004-S10 — a teacher shares a quiz with the teachers of the school.
 * docs/product/slices/ACA-004-S10-share-a-quiz.md
 *
 * Each test makes a school of its own (see `quiz-school.ts`), with a second teacher of two courses, and removes
 * it, so no other spec's teachers or counts change.
 */
const TEXTS = {
  es: {
    share: 'Compartir con los docentes del colegio',
    save: 'Guardar',
    saved: 'Quiz guardado',
    mark: 'Compartido',
    mine: 'Mis quizzes',
    tab: 'Compartidos en el colegio',
    empty: 'Nadie ha compartido un quiz todavía',
    by: 'Compartido por Dora Notas',
    rightAnswer: 'Respuesta correcta',
    written: 'El estudiante escribe la respuesta y la califica el docente.',
    questions: '2 preguntas',
    points: '20 puntos',
    copy: 'Copiar a uno de mis cursos',
    course: 'Curso',
    copyQuiz: 'Copiar quiz',
    copied: 'Quiz copiado',
    notFound: 'Este quiz no existe o ya no está compartido',
    back: 'Volver a los compartidos',
  },
  en: {
    share: 'Share with the school’s teachers',
    save: 'Save',
    saved: 'Quiz saved',
    mark: 'Shared',
    mine: 'My quizzes',
    tab: 'Shared at school',
    empty: 'No one has shared a quiz yet',
    by: 'Shared by Dora Notas',
    rightAnswer: 'Right answer',
    written: 'The student writes the answer and the teacher grades it.',
    questions: '2 questions',
    points: '20 points',
    copy: 'Copy to one of my courses',
    course: 'Course',
    copyQuiz: 'Copy quiz',
    copied: 'Quiz copied',
    notFound: 'This quiz doesn’t exist or is no longer shared',
    back: 'Back to shared quizzes',
  },
} as const;

/** Another teacher of the school, with two courses. Removed with the school. */
async function addColleague(school: School, language: Language, tag: string) {
  return database(async (prisma) => {
    const email = `colega.${tag}@notas.skooltrak.test`.toLowerCase();
    const owner = await prisma.user.findFirstOrThrow({ where: { email: school.teacher } });
    const { password, roleId, organizationId } = owner;
    const user = await prisma.user.create({
      data: {
        email,
        name: 'Eva Notas',
        firstName: 'Eva',
        lastName: 'Notas',
        password,
        emailVerified: true,
        language,
        roleId,
        organizationId,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId: school.organizationId, userId: user.id, role: 'member' },
    });
    const teacher = await prisma.teacher.create({
      data: {
        userId: user.id,
        firstName: 'Eva',
        fatherName: 'Notas',
        organizationId: school.organizationId,
        gender: 'FEMALE',
      },
    });
    const { schoolId, studyPlanId } = await prisma.course.findUniqueOrThrow({
      where: { id: school.courseId },
    });
    // A subject each: a school has one course of a subject in a study plan.
    for (const [name, code] of [
      ['Arte', 'ART7'],
      ['Música', 'MUS7'],
    ]) {
      const subject = await prisma.subject.create({
        data: { organizationId: school.organizationId, name, code, area: 'Artes' },
      });
      await prisma.course.create({
        data: {
          name: `${name} 7°`,
          code,
          shortName: code,
          organizationId: school.organizationId,
          schoolId,
          subjectId: subject.id,
          studyPlanId,
          teacherId: teacher.id,
        },
      });
    }
    return email;
  });
}

async function signInAs(page: Page, request: Parameters<typeof signIn>[1], email: string) {
  await page.evaluate(() => localStorage.clear()).catch(() => undefined);
  await signIn(page, request, email);
}

test.use({ storageState: { cookies: [], origins: [] } });

for (const language of ['es', 'en'] as const) {
  for (const width of [1280, 390]) {
    const t = TEXTS[language];
    const tag = `share-${language}-${width}`;
    const title = `Compartible ${language} ${width}`;

    test.describe(`sharing a quiz, ${language} at ${width}px @FR-ACA-004.24`, () => {
      test.use({ viewport: { width, height: 844 } });
      test.afterEach(async () => {
        await removeSchools(tag);
      });

      test('shares, a colleague finds, reads and copies it, and the owner stops sharing', async ({ page, request }) => {
        test.slow();
        await removeSchools(tag);
        const school = await makeSchool(language, tag);
        const colleague = await addColleague(school, language, tag);
        const quizId = await makeQuiz(request, school, title, null);
        const address = `/quizzes/shared/${quizId}`;
        const share = page.getByRole('checkbox', { name: t.share });
        const save = async () => {
          const saved = page.waitForResponse(
            (r) => r.url().includes(`/api/v1/quizzes/${quizId}`) && r.request().method() === 'PATCH',
          );
          await page.getByRole('button', { name: t.save, exact: true }).click();
          expect((await saved).ok()).toBeTruthy();
          await expect(page.getByText(t.saved).last()).toBeVisible();
        };

        // Private: the colleague neither lists it nor opens it.
        await signInAs(page, request, colleague);
        await page.goto('/quizzes');
        await page.getByRole('tab', { name: t.tab }).click();
        await expect(page).toHaveURL(/tab=shared/);
        await expect(page.getByText(t.empty)).toBeVisible();
        await page.goto(address);
        await expect(page.getByText(t.notFound)).toBeVisible();

        // The owner shares it.
        await signInAs(page, request, school.teacher);
        await page.goto(`/quizzes/${quizId}`);
        await expect(share).not.toBeChecked();
        if (width === 390) await tappable(page.getByTestId('quiz-share').locator('label'));
        await share.check();
        await save();
        await fits(page);
        await page.goto('/quizzes');
        await expect(rowOf(page, title)).toContainText(t.mark);
        await fits(page);

        // The colleague finds it, and Back returns to their own list.
        await signInAs(page, request, colleague);
        await page.goto('/quizzes');
        const tab = page.getByRole('tab', { name: t.tab });
        if (width === 390) await tappable(tab);
        await tab.click();
        const row = rowOf(page, title);
        // On a phone the sort has a line of its own, wide enough to read.
        if (width === 390) {
          const sort = page.locator('app-shared-quiz-table ui-table-toolbar select');
          await expect(sort).toBeVisible();
          expect((await sort.boundingBox())?.width).toBeGreaterThanOrEqual(200);
        }
        await expect(row).toContainText('Fracciones 7°');
        await expect(row).toContainText('Dora Notas');
        // A phone's row says them in words; the table has them in their own columns.
        if (width === 390) {
          await expect(row).toContainText(t.questions);
          await expect(row).toContainText(t.points);
        }
        await fits(page);
        await page.goBack();
        await expect(page.getByRole('tab', { name: t.mine })).toHaveAttribute('aria-selected', 'true');
        await page.goForward();

        // Reads it.
        await rowOf(page, title).getByRole('link', { name: title }).click();
        await expect(page).toHaveURL(new RegExp(`${address}$`));
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await expect(page.getByText(t.by)).toBeVisible();
        await expect(page.getByText(`${t.questions} · ${t.points}`)).toBeVisible();
        await expect(page.getByTestId('shared-option').filter({ hasText: 'Dos' })).toContainText(t.rightAnswer);
        await expect(page.getByTestId('shared-option').filter({ hasText: 'Tres' })).not.toContainText(t.rightAnswer);
        await expect(page.getByText(t.written)).toBeVisible();
        await fits(page);

        // Copies it: no course is chosen for a teacher with two.
        const copy = page.getByRole('button', { name: t.copy });
        if (width === 390) await tappable(copy);
        await copy.click();
        const dialog = page.getByRole('dialog');
        const course = dialog.getByRole('combobox', { name: t.course });
        await expect(course).toHaveValue('');
        await course.click();
        await page.getByRole('option', { name: 'Arte 7° · Notas' }).click();
        await dialog.getByRole('button', { name: t.copyQuiz }).click();
        await expect(page.getByText(t.copied)).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/quizzes/(?!shared|${quizId})[a-z0-9]+$`));
        await expect(page.getByRole('checkbox', { name: t.share })).not.toBeChecked();
        const copyAddress = new URL(page.url()).pathname;

        // The owner stops sharing.
        await signInAs(page, request, school.teacher);
        await page.goto(`/quizzes/${quizId}`);
        await expect(share).toBeChecked();
        await share.uncheck();
        await save();

        // The address answers not found, and the copy stays.
        await signInAs(page, request, colleague);
        await page.goto(address);
        await expect(page.getByText(t.notFound)).toBeVisible();
        await fits(page);
        await page.getByRole('link', { name: t.back }).click();
        await expect(page).toHaveURL(/\/quizzes\?tab=shared$/);
        await expect(page.getByText(t.empty)).toBeVisible();
        await page.goto(copyAddress);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      });
    });
  }
}
