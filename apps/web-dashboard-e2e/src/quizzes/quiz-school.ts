import { APIRequestContext, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { data } from '../support/fixtures';
import { bearer, database, Language } from './quiz-helpers';

/**
 * A school of a test's own (a course, its category, a teacher and three students), removed after it, so that no
 * other spec's courses, quizzes, gradebook or counts change. The periods and the grade scale are the seeded ones.
 */
const PREFIX = 'Notas E2E';
/** Ana takes it and gets 14 of 20, Beto 10, and Carla doesn't take it. */
export const STUDENTS = ['Ana', 'Beto', 'Carla'];

export interface School {
  organizationId: string;
  courseId: string;
  teacher: string;
  students: string[];
}

export async function makeSchool(language: Language, tag: string): Promise<School> {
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
export async function removeSchools(tag: string) {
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

export const headersOf = async (request: APIRequestContext, email: string) => ({
  Authorization: `Bearer ${await bearer(request, email)}`,
});

/**
 * A quiz of 20 points, open unless said otherwise: one choice and one written answer of 10 each. Without the
 * written one it is of 10, and scores show at once.
 */
export async function makeQuiz(
  request: APIRequestContext,
  school: School,
  title: string,
  times: { opensAt: string; closesAt: string } | null = { opensAt: '2020-01-12T08:00', closesAt: '2099-01-12T09:00' },
  { written = true, timeLimitMinutes = null as number | null } = {},
) {
  const headers = await headersOf(request, school.teacher);
  const options = ['Dos', 'Tres'].map((option, i) => ({ option, isCorrect: i === 0 }));
  const created = await request.post('/api/v1/quizzes', {
    headers,
    data: {
      title,
      courseId: school.courseId,
      timeLimitMinutes,
      questions: [
        { type: 'SINGLE_CHOICE', question: '<p>¿Cuánto es 1 + 1?</p>', points: 10, options },
        ...(written ? [{ type: 'TEXT', question: '<p>Explica por qué.</p>', points: 10, options: [] }] : []),
      ],
    },
  });
  expect(created.ok()).toBeTruthy();
  const quiz = (await created.json()) as { id: string; groups: { id: string }[] };
  if (!times) return quiz.id;
  const scheduled = await request.put(`/api/v1/quizzes/${quiz.id}/schedules`, {
    headers,
    data: {
      classGroupIds: [quiz.groups[0].id],
      ...times,
    },
  });
  expect(scheduled.ok()).toBeTruthy();
  return quiz.id;
}

export async function handIn(request: APIRequestContext, email: string, quizId: string, written: string) {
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
export async function grade(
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

export const close = (quizId: string) =>
  database((prisma) =>
    prisma.quizSchedule.updateMany({ where: { quizId }, data: { closesAt: new Date(Date.now() - 60_000) } }),
  );
