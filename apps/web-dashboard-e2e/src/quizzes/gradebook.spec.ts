import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { data } from '../support/fixtures';
import { bearer, database, fits, Language, signIn, tappable } from './quiz-helpers';

/**
 * ACA-004-S07 — a quiz's scores to the gradebook.
 * docs/product/slices/ACA-004-S07-gradebook.md
 *
 * Each test makes a school of its own (a course, its category and three students) and removes it, so that no
 * other spec's gradebook, courses or counts change. The periods and the grade scale are the seeded ones. A
 * closing time must be in the future when it is saved, so the test closes the group in the e2e database.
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
    oneChange: '1 would change',
    sendAgain: 'Send again',
    change: 'Now: 3.8. Changes to: 4.6',
    reason: /^Reason for the change/,
    needsReason: 'Give the reason for the change, between 3 and 300 characters',
  },
} as const;

const PREFIX = 'Notas E2E';
/** Ana takes it and gets 14 of 20, Beto 10, and Carla doesn't take it. */
const STUDENTS = ['Ana', 'Beto', 'Carla'];

interface School {
  organizationId: string;
  courseId: string;
  teacher: string;
  students: string[];
}

async function makeSchool(language: Language, tag: string): Promise<School> {
  return database(async (prisma) => {
    const name = `${PREFIX} ${tag}`;
    const email = (who: string) => `${who}.${tag}@notas.skooltrak.test`.toLowerCase();
    const { password } = await prisma.user.findFirstOrThrow({ where: { email: data.englishStudent.teacher.email } });
    const roleId = async (role: string) => (await prisma.role.findFirstOrThrow({ where: { name: role } })).id;
    const organization = await prisma.organization.create({
      data: { name, description: 'Datos de prueba e2e (ACA-004)', onboardingCompleted: true },
    });
    const organizationId = organization.id;
    const school = await prisma.school.create({
      data: {
        organizationId,
        name,
        shortName: 'NOTAS',
        logo: '',
        address: 'Calle 1',
        city: 'Ciudad',
        state: 'Estado',
        zip: '0000',
        country: 'PA',
        email: email('escuela'),
        phone: '000-0000',
        website: 'https://skooltrak.test',
        currentYear: new Date().getFullYear(),
      },
    });
    const schoolId = school.id;
    const account = async (who: string, firstName: string, role: string) => {
      const user = await prisma.user.create({
        data: {
          email: email(who),
          name: `${firstName} Notas`,
          firstName,
          lastName: 'Notas',
          password,
          emailVerified: true,
          language,
          roleId: await roleId(role),
          organizationId,
          onboardingStep: 'completed',
        },
      });
      await prisma.account.create({
        data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password },
      });
      await prisma.member.create({ data: { id: randomUUID(), organizationId, userId: user.id, role: 'member' } });
      return user;
    };
    const teacherUser = await account('docente', 'Dora', 'TEACHER');
    const teacher = await prisma.teacher.create({
      data: { userId: teacherUser.id, firstName: 'Dora', fatherName: 'Notas', organizationId, gender: 'FEMALE' },
    });
    const metric = await prisma.gradeMetric.findFirstOrThrow({ where: { name: data.metric.name } });
    const degree = await prisma.degree.create({ data: { name: 'Notas', shortName: 'NT', schoolId } });
    const studyPlan = await prisma.studyPlan.create({
      data: {
        name: 'Notas',
        shortName: 'NT',
        level: 7,
        description: 'Notas',
        degreeId: degree.id,
        schoolId,
        gradeMetricId: metric.id,
      },
    });
    const subject = await prisma.subject.create({
      data: { organizationId, name: 'Fracciones', code: 'NOT', area: 'Exactas' },
    });
    const course = await prisma.course.create({
      data: {
        name: 'Fracciones 7°',
        code: 'NOT7',
        shortName: 'NOT7',
        organizationId,
        schoolId,
        subjectId: subject.id,
        studyPlanId: studyPlan.id,
        teacherId: teacher.id,
      },
    });
    await prisma.gradeBucket.create({ data: { name: 'Pruebas', weight: 100, courseId: course.id } });
    const group = await prisma.classGroup.create({
      data: { name: '7°N', organizationId, schoolId, studyPlanId: studyPlan.id, active: true },
    });
    const household = await prisma.household.create({
      data: { organizationId, name, address: 'Calle 1', phone: '000-0000' },
    });
    const students: string[] = [];
    for (const [i, firstName] of STUDENTS.entries()) {
      const user = await account(`alumno${i}`, firstName, 'STUDENT');
      students.push(user.email);
      await prisma.student.create({
        data: {
          firstName,
          middleName: '',
          fatherName: 'Notas',
          motherName: '',
          studentCode: `NOT-${i}`,
          documentId: `NOT-${i}`,
          organizationId,
          schoolId,
          classGroupId: group.id,
          userId: user.id,
          householdId: household.id,
          birthDate: new Date('2013-04-01'),
          gender: 'FEMALE',
          phone: '000-0000',
          courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } },
        },
      });
    }
    return { organizationId, courseId: course.id, teacher: teacherUser.email, students };
  });
}

/** Removes the schools a test made, what hangs from their courses first. */
async function removeSchools(tag: string) {
  await database(async (prisma) => {
    const made = await prisma.organization.findMany({ where: { name: `${PREFIX} ${tag}` }, select: { id: true } });
    for (const { id: organizationId } of made) {
      const course = { course: { organizationId } };
      await prisma.quizAttempt.deleteMany({ where: { quiz: { organizationId } } });
      await prisma.grade.deleteMany({ where: course });
      await prisma.quiz.deleteMany({ where: { organizationId } });
      await prisma.gradeBucket.deleteMany({ where: course });
      await prisma.student.deleteMany({ where: { organizationId } });
      await prisma.course.deleteMany({ where: { organizationId } });
      await prisma.classGroup.deleteMany({ where: { organizationId } });
      await prisma.teacher.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.delete({ where: { id: organizationId } });
    }
  });
}

const headersOf = async (request: APIRequestContext, email: string) => ({
  Authorization: `Bearer ${await bearer(request, email)}`,
});

/** A quiz of 20 points, open: one choice and one written answer of 10 each. */
async function makeQuiz(request: APIRequestContext, school: School, title: string) {
  const headers = await headersOf(request, school.teacher);
  const options = ['Dos', 'Tres'].map((option, i) => ({ option, isCorrect: i === 0 }));
  const created = await request.post('/api/v1/quizzes', {
    headers,
    data: {
      title,
      courseId: school.courseId,
      timeLimitMinutes: null,
      questions: [
        { type: 'SINGLE_CHOICE', question: '<p>¿Cuánto es 1 + 1?</p>', points: 10, options },
        { type: 'TEXT', question: '<p>Explica por qué.</p>', points: 10, options: [] },
      ],
    },
  });
  expect(created.ok()).toBeTruthy();
  const quiz = (await created.json()) as { id: string; groups: { id: string }[] };
  const scheduled = await request.put(`/api/v1/quizzes/${quiz.id}/schedules`, {
    headers,
    data: {
      classGroupIds: [quiz.groups[0].id],
      opensAt: '2020-01-12T08:00',
      closesAt: '2099-01-12T09:00',
    },
  });
  expect(scheduled.ok()).toBeTruthy();
  return quiz.id;
}

async function handIn(request: APIRequestContext, email: string, quizId: string, written: string) {
  const headers = await headersOf(request, email);
  const started = await request.post(`/api/v1/me/quizzes/${quizId}/attempt`, { headers, data: {} });
  expect(started.ok()).toBeTruthy();
  const { attempt, questions } = (await started.json()) as {
    attempt: { id: string };
    questions: { id: string; options: { id: string; text: string }[] }[];
  };
  const url = `/api/v1/me/quiz-attempts/${attempt.id}`;
  const right = questions[0].options.find((o) => o.text === 'Dos')?.id;
  for (const [question, answer] of [
    [questions[0].id, { optionIds: [right] }],
    [questions[1].id, { optionIds: [], text: written }],
  ] as const) {
    expect((await request.put(`${url}/answers/${question}`, { headers, data: answer })).ok()).toBeTruthy();
  }
  expect((await request.post(`${url}/submit`, { headers, data: {} })).ok()).toBeTruthy();
}

/** Gives the written answer of a student their points, as the teacher. */
async function grade(
  request: APIRequestContext,
  school: School,
  quizId: string,
  firstName: string,
  points: number,
  reason?: string,
) {
  const headers = await headersOf(request, school.teacher);
  const read = await request.get(`/api/v1/quizzes/${quizId}/to-grade`, { headers });
  const { answers } = (await read.json()) as {
    answers: { id: string; version: string; student: { firstName: string } }[];
  };
  const answer = answers.find((a) => a.student.firstName === firstName);
  const saved = await request.patch(`/api/v1/quiz-answers/${answer?.id}`, {
    headers,
    data: { points, version: answer?.version, ...(reason && { reason }) },
  });
  expect(saved.ok()).toBeTruthy();
}

const close = (quizId: string) =>
  database((prisma) =>
    prisma.quizSchedule.updateMany({ where: { quizId }, data: { closesAt: new Date(Date.now() - 60_000) } }),
  );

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
        await expect(header).toContainText('Borrador');
        await expect(header.getByRole('link', { name: `Ver el quiz ${title}` })).toBeVisible();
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
