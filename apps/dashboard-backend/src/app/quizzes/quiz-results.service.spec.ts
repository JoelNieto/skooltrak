jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { Logger } from '@nestjs/common';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { QuizResultsService } from './quiz-results.service';
import { admin, ana, beto, guardian, otherAdmin, quizStore, session, student } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

/** School SCH1 is in Panama, UTC-5. */
const OPENS = new Date('2027-01-10T13:00:00Z');
const CLOSES = new Date('2027-01-10T15:00:00Z');
const at = (iso: string) => new Date(iso);
const after = (date: Date, ms: number) => new Date(date.getTime() + ms);

const sara = student;
const bruno = session('u-student-b', 'STUDENT');

const conflict = (message: string) => ({ status: 409, response: expect.objectContaining({ message }) });
const notFound = (message = 'Quiz no encontrado') => ({ status: 404, response: expect.objectContaining({ message }) });
const NO_SCHEDULE = 'Este grupo no tiene un horario para este quiz';

describe('quiz scores and results (ACA-004-S05)', () => {
  let store: ReturnType<typeof quizStore>;
  let students: StudentQuizzesService;
  let teacher: QuizzesService;
  let results: QuizResultsService;
  let job: QuizDeadlinesService;
  let now: Date;
  const clock = { now: () => now };

  beforeEach(() => {
    store = quizStore();
    now = at('2027-01-10T14:00:00Z');
    students = new StudentQuizzesService(store.prisma, clock);
    teacher = new QuizzesService(store.prisma, clock);
    results = new QuizResultsService(store.prisma, clock);
    job = new QuizDeadlinesService(store.prisma, clock);
  });

  /** A quiz of C1 with a single choice, a multiple choice and, if `written`, a written question; for 7° A. */
  const seed = ({ written = false, showAnswers = true, groups = ['GA'] } = {}) => {
    store.seed({ id: 'quiz', showAnswers });
    const question = (id: string, type: string, position: number, correct: number[], options: number) =>
      store.seedQuestion(
        { id, quizId: 'quiz', type, question: `<p>${id}</p>`, points: 2, position },
        Array.from({ length: options }, (_, i) => ({
          id: `${id}-${i}`,
          option: `${i}`,
          isCorrect: correct.includes(i),
          position: i,
        })),
      );
    question('one', 'SINGLE_CHOICE', 0, [0], 2);
    question('many', 'MULTIPLE_CHOICE', 1, [0, 2], 3);
    if (written) question('text', 'TEXT', 2, [], 0);
    for (const classGroupId of groups) store.seedSchedule({ quizId: 'quiz', classGroupId, opensAt: OPENS, closesAt: CLOSES });
  };

  const attempts = () => store.rows().attempts;
  const answer = async (answers: Record<string, object>, user = sara) => {
    const { attempt } = await students.start(user, 'quiz');
    for (const [question, input] of Object.entries(answers)) {
      await students.saveAnswer(user, attempt?.id as string, question, input);
    }
    return attempt?.id as string;
  };
  const handIn = async (answers: Record<string, object>, user = sara) => {
    const id = await answer(answers, user);
    return students.submit(user, id);
  };
  const RIGHT = { one: { optionIds: ['one-0'] }, many: { optionIds: ['many-2', 'many-0'] } };
  const closed = () => (now = after(CLOSES, 60_000));
  const read = (user = sara) => students.findOne(user, 'quiz');

  describe('grading (FR-ACA-004.13, BR .10)', () => {
    beforeEach(() => seed());

    it('grades on handing in, once', async () => {
      const done = await handIn(RIGHT);
      expect(done.result).toEqual({ status: 'SCORED', score: 4, answers: 'LATER' });
      expect(attempts()[0]).toMatchObject({ score: 4, gradedAt: now });
      const gradedAt = now;
      now = after(now, 60_000);
      await students.submit(sara, attempts()[0].id);
      await job.handInOutOfTime();
      expect(attempts()[0].gradedAt).toEqual(gradedAt);
    });

    it.each([
      ['the job', () => job.handInOutOfTime()],
      ['the student’s list', () => students.findAll(sara)],
      ['the student’s quiz', () => read()],
      ['a start', () => students.start(sara, 'quiz').catch(() => undefined)],
      ['a late answer', () => students.saveAnswer(sara, attempts()[0].id, 'one', {}).catch(() => undefined)],
      ['the results', () => results.results(ana, 'quiz')],
      ['the attempt', () => results.attempt(ana, 'quiz', attempts()[0].id)],
      [
        'moving the closing',
        () =>
          teacher.schedule(ana, 'quiz', { classGroupIds: ['GA'], opensAt: '2027-01-10T08:00', closesAt: '2027-01-10T12:00' }),
      ],
    ] as [string, () => Promise<unknown>][])('grades what ran out of time, found by %s', async (_name, find) => {
      await answer(RIGHT);
      // Past the deadline and its grace, and before the closing that is moved later.
      now = at('2027-01-10T14:30:00Z');
      attempts()[0].deadlineAt = at('2027-01-10T14:20:00Z');
      await find();
      expect(attempts()[0]).toMatchObject({ autoSubmitted: true, score: 4, gradedAt: now });
    });

    it('grades an attempt handed in before there was grading', async () => {
      store.seedAttempt({ quizId: 'quiz', submittedAt: now });
      expect((await read()).result).toMatchObject({ status: 'SCORED', score: 0 });
    });

    it('goes on with the rest when one fails, without answers or scores in the log', async () => {
      const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      store.seedAttempt({ quizId: 'quiz', submittedAt: now });
      store.seedAttempt({ quizId: 'quiz', studentId: 's-beto', submittedAt: now });
      store.failure.grading = attempts()[0].id;
      await job.handInOutOfTime();
      expect(attempts().map((a) => a.score)).toEqual([null, 0]);
      expect(log.mock.calls).toEqual([[`Grading attempt ${attempts()[0].id} failed (Error)`]]);
      expect((await read()).result).toMatchObject({ status: 'WAITING' });
      delete store.failure.grading;
      await job.handInOutOfTime();
      expect(attempts()[0].score).toBe(0);
      log.mockRestore();
    });
  });

  describe('what the student reads (FR-ACA-004.17, BR .11, .14)', () => {
    /** Every answer of the API to the student, and every query made for them. */
    const everything = async () => {
      const id = attempts()[0].id;
      return JSON.stringify([await students.findAll(sara), await read(), await students.submit(sara, id)]);
    };
    const hidden = async () => {
      store.selects.length = 0;
      const responses = await everything();
      expect(responses).not.toMatch(/isCorrect|earned|comment|review|written/);
      expect(JSON.stringify(store.selects)).not.toMatch(/isCorrect|comment/);
    };

    it('has no result until handed in', async () => {
      seed();
      expect(await read()).not.toHaveProperty('result');
      await students.start(sara, 'quiz');
      expect(await read()).not.toHaveProperty('result');
    });

    it('reads the score at once, and the right answers when the quiz has closed for every group', async () => {
      seed({ groups: ['GA', 'GB'] });
      store.rows().schedules[1].closesAt = after(CLOSES, 3_600_000);
      await handIn({ one: { optionIds: ['one-0'] }, many: { optionIds: ['many-0'] } });
      // Their own group has closed, and the other is still open.
      closed();
      expect((await read()).result).toEqual({ status: 'SCORED', score: 2, answers: 'LATER' });
      expect((await students.findAll(sara)).data[0]).toMatchObject({ totalPoints: 4, result: { score: 2 } });
      await hidden();
      // Answers can still arrive during the seconds of grace.
      now = after(CLOSES, 3_600_000 + 10_000);
      await hidden();
      now = after(now, 1);
      const shown = await read();
      expect(shown.result).toEqual({ status: 'SCORED', score: 2, answers: 'SHOWN' });
      expect(shown.review).toEqual([
        {
          id: 'one',
          type: 'SINGLE_CHOICE',
          text: '<p>one</p>',
          points: 2,
          earned: 2,
          optionIds: ['one-0'],
          answerText: null,
          options: [
            { id: 'one-0', text: '0', isCorrect: true },
            { id: 'one-1', text: '1', isCorrect: false },
          ],
          comment: null,
        },
        expect.objectContaining({ id: 'many', earned: 0, optionIds: ['many-0'] }),
      ]);
      // The list never carries the review.
      expect(JSON.stringify(await students.findAll(sara))).not.toMatch(/isCorrect|earned|comment|review|written/);
    });

    it('hides them again when the quiz opens again, for a moved closing or a new group', async () => {
      seed();
      await handIn(RIGHT);
      closed();
      expect((await read()).review).toHaveLength(2);
      const schedule = (classGroupIds: string[]) =>
        teacher.schedule(ana, 'quiz', { classGroupIds, opensAt: '2027-01-10T08:00', closesAt: '2027-01-10T18:00' });
      await schedule(['GB']);
      expect((await read()).result).toMatchObject({ answers: 'LATER', score: 4 });
      await hidden();
      await teacher.unschedule(ana, 'quiz', 'GB');
      await schedule(['GA']);
      await hidden();
    });

    it('never shows the right answers when the teacher turned them off', async () => {
      seed({ showAnswers: false });
      await handIn(RIGHT);
      closed();
      expect((await read()).result).toEqual({ status: 'SCORED', score: 4, answers: 'NEVER' });
      await hidden();
      await teacher.update(ana, 'quiz', { showAnswers: true });
      expect((await read()).review).toHaveLength(2);
    });

    it('gives no review to a student who missed it', async () => {
      seed();
      closed();
      const missed = await read();
      expect(missed.status).toBe('MISSED');
      expect(missed).not.toHaveProperty('result');
      expect(missed).not.toHaveProperty('review');
    });

    it('waits for the teacher with written questions, answered or not', async () => {
      seed({ written: true });
      await handIn(RIGHT);
      expect((await read()).result).toEqual({ status: 'WAITING', answers: 'LATER' });
      closed();
      expect((await read()).result).toEqual({ status: 'WAITING', answers: 'LATER' });
      await hidden();
      await results.publish(ana, 'quiz', 'GA');
      expect((await read()).result).toEqual({ status: 'SCORED', score: 4, answers: 'SHOWN' });
      expect((await read()).review?.[2]).toMatchObject({ id: 'text', earned: 0, answerText: null });
      await results.unpublish(admin, 'quiz', 'GA');
      expect((await read()).result).toEqual({ status: 'WAITING', answers: 'LATER' });
      await hidden();
    });

    it('goes by the group the attempt was started in', async () => {
      seed({ written: true, groups: ['GA', 'GB'] });
      await handIn(RIGHT);
      store.rows().students[0].classGroupId = 'GB';
      closed();
      await results.publish(ana, 'quiz', 'GB');
      expect((await read()).result).toMatchObject({ status: 'WAITING' });
      await results.publish(ana, 'quiz', 'GA');
      expect((await read()).result).toMatchObject({ status: 'SCORED', answers: 'SHOWN' });
    });
  });

  describe('the results of a group (FR-ACA-004.15)', () => {
    it('lists who handed in, who is taking it and who hasn’t started, with the scores per question', async () => {
      seed({ written: true, groups: ['GB', 'GA'] });
      // Ana and Bruno of 7° A, by first name; Sara handed in.
      store.rows().students[2].classGroupId = 'GA';
      store.rows().enrollments[2].excluded = false;
      store.rows().enrollments.push({ courseId: 'C1', studentId: 's-out', excluded: false });
      await handIn({ one: { optionIds: ['one-0'] }, many: { optionIds: ['many-1'] } });
      await students.start(session('u-exempt', 'STUDENT'), 'quiz');

      const page = await results.results(ana, 'quiz');
      expect(page.groups.map((g) => [g.id, g.state, g.published])).toEqual([
        ['GA', 'OPEN', false],
        ['GB', 'OPEN', false],
      ]);
      expect(page).toMatchObject({
        classGroupId: 'GA',
        hasWritten: true,
        totalPoints: 6,
        totals: { students: 3, handedIn: 1, inProgress: 1, notStarted: 1, leftToGrade: 0 },
        average: 2,
      });
      expect(page.students.map((s) => [s.fatherName, s.status, s.score, s.answeredCount])).toEqual([
        ['Exenta', 'IN_PROGRESS', null, 0],
        ['Ortiz', 'NOT_STARTED', null, 0],
        ['Zamora', 'HANDED_IN', 2, 2],
      ]);
      expect(page.questions.map((q) => [q.number, q.correctShare, q.answered])).toEqual([
        [1, 1, 1],
        [2, 0, 1],
        [3, 0, 0],
      ]);
      expect(page.publish).toEqual({
        published: false,
        answering: 1,
        publishedAt: null,
        publishedBy: null,
        canPublish: false,
        reasons: ['NOT_CLOSED', 'IN_PROGRESS'],
      });

      // The one who never started missed it; the one taking it ran out of time.
      closed();
      const later = await results.results(ana, 'quiz', 'GA');
      expect(later.students.map((s) => s.status)).toEqual(['HANDED_IN', 'MISSED', 'HANDED_IN']);
      expect(later.publish).toMatchObject({ canPublish: true, reasons: [] });
    });

    it('lists them by first name and then surnames, as the gradebook', async () => {
      seed();
      const [sara, , eva, omar] = store.rows().students;
      Object.assign(sara, { firstName: 'Ana', fatherName: 'Zamora', motherName: null });
      Object.assign(eva, { firstName: 'Ana', fatherName: 'Arias', motherName: 'Solís', classGroupId: 'GA' });
      Object.assign(omar, { firstName: 'Ana', fatherName: 'Arias', motherName: 'Batista' });
      store.rows().enrollments[2].excluded = false;
      store.rows().enrollments.push({ courseId: 'C1', studentId: 's-out', excluded: false });

      const page = await results.results(ana, 'quiz');
      expect(page.students.map((s) => [s.fatherName, s.motherName])).toEqual([
        ['Arias', 'Batista'],
        ['Arias', 'Solís'],
        ['Zamora', null],
      ]);
    });

    it('keeps with the group whoever started there and moved, and not in the new one', async () => {
      seed({ groups: ['GA', 'GB'] });
      await handIn(RIGHT);
      store.rows().students[0].classGroupId = 'GB';
      store.rows().enrollments[0].excluded = true;
      const names = async (group: string) => (await results.results(ana, 'quiz', group)).students.map((s) => s.studentId);
      expect(await names('GA')).toEqual(['s-sara']);
      expect(await names('GB')).toEqual(['s-beto']);
    });

    it('has no result for a question while a written answer to it waits, blank ones or not', async () => {
      seed({ written: true, groups: ['GA'] });
      await handIn({ one: { optionIds: ['one-0'] }, text: { text: 'Porque sí' } });
      // Another one of the group hands in with the written question left blank.
      store.rows().enrollments[2].excluded = false;
      const eva = session('u-exempt', 'STUDENT');
      const { attempt } = await students.start(eva, 'quiz');
      await students.submit(eva, attempt?.id as string);

      const page = await results.results(ana, 'quiz');
      expect(page.totals).toMatchObject({ handedIn: 2, leftToGrade: 1 });
      expect(page.questions.map((q) => [q.number, q.correctShare, q.answered])).toEqual([
        [1, 0.5, 1],
        [2, 0, 0],
        [3, null, 1],
      ]);
    });

    it('has nothing to count without attempts, and nothing to show without a schedule', async () => {
      seed();
      const empty = await results.results(ana, 'quiz');
      expect(empty.average).toBeNull();
      expect(empty.questions.map((q) => q.correctShare)).toEqual([null, null]);
      expect(empty.publish).toMatchObject({ published: false, canPublish: false, reasons: ['NO_WRITTEN'] });
      closed();
      expect((await results.results(ana, 'quiz')).publish).toMatchObject({ published: true, publishedAt: null });

      store.seed({ id: 'draft' });
      expect(await results.results(ana, 'draft')).toMatchObject({ groups: [], classGroupId: null, students: [] });
      await expect(results.results(ana, 'quiz', 'GB')).rejects.toMatchObject(notFound(NO_SCHEDULE));
    });

    it('opens a handed-in attempt with the answers and the key, and not one in progress', async () => {
      seed({ written: true });
      const id = await answer({ many: RIGHT.many, text: { text: 'porque sí' } });
      await expect(results.attempt(ana, 'quiz', id)).rejects.toMatchObject(
        conflict('El estudiante todavía está respondiendo; verás sus respuestas cuando entregue'),
      );
      await students.submit(sara, id);
      const opened = await results.attempt(ana, 'quiz', id);
      expect(opened).toMatchObject({
        student: { id: 's-sara', fatherName: 'Zamora' },
        classGroup: { id: 'GA', name: '7° A' },
        score: null,
        totalPoints: 6,
        leftToGrade: 1,
      });
      expect(opened.questions.map((q) => [q.earned, q.answered, q.optionIds, q.answerText])).toEqual([
        [0, false, [], null],
        [2, true, ['many-0', 'many-2'], null],
        [null, true, [], 'porque sí'],
      ]);
      expect(opened.questions[0].options[0]).toEqual({ id: 'one-0', option: '0', isCorrect: true });
      await expect(results.attempt(ana, 'quiz', 'none')).rejects.toMatchObject(notFound());
    });
  });

  describe('publishing (FR-ACA-004.17, BR .13)', () => {
    const published = () => store.rows().schedules[0].resultsPublishedAt ?? null;

    it('is refused before the closing, during the grace of an answer and with answers to grade', async () => {
      seed({ written: true });
      const id = await answer({ text: { text: 'mi respuesta' } });
      const publish = () => results.publish(ana, 'quiz', 'GA');
      const notClosed = conflict('El grupo todavía no ha cerrado; publica los resultados cuando cierre');
      await expect(publish()).rejects.toMatchObject(notClosed);
      now = after(CLOSES, 5_000);
      await expect(publish()).rejects.toMatchObject(notClosed);
      expect(attempts()[0].submittedAt).toBeNull();
      closed();
      await expect(publish()).rejects.toMatchObject(conflict('Faltan respuestas por calificar'));
      expect((await results.results(ana, 'quiz')).publish.reasons).toEqual(['LEFT_TO_GRADE']);
      expect((await results.results(ana, 'quiz')).totals.leftToGrade).toBe(1);
      expect(published()).toBeNull();
      expect(id).toBe(attempts()[0].id);
    });

    it('is refused without written questions, or for a group that isn’t scheduled', async () => {
      seed();
      closed();
      await expect(results.publish(ana, 'quiz', 'GA')).rejects.toMatchObject(
        conflict('Un quiz sin preguntas escritas no necesita publicarse'),
      );
      await expect(results.publish(ana, 'quiz', 'GB')).rejects.toMatchObject(notFound(NO_SCHEDULE));
    });

    it('keeps who and when the first time, and only an administrator takes it back', async () => {
      seed({ written: true });
      await handIn({ text: { text: '  ' } });
      closed();
      const first = await results.publish(ana, 'quiz', 'GA');
      expect(first.publish).toEqual({
        published: true,
        answering: 0,
        publishedAt: now,
        publishedBy: 'Ana Ríos',
        canPublish: false,
        reasons: [],
      });
      const at0 = now;
      now = after(now, 60_000);
      expect((await results.publish(admin, 'quiz', 'GA')).publish).toMatchObject({
        publishedAt: at0,
        publishedBy: 'Ana Ríos',
      });
      await expect(results.unpublish(ana, 'quiz', 'GA')).rejects.toMatchObject({
        status: 403,
        response: expect.objectContaining({ message: 'Solo un administrador puede retirar los resultados publicados' }),
      });
      expect(published()).toEqual(at0);
      expect((await results.unpublish(admin, 'quiz', 'GA')).publish.published).toBe(false);
      expect((await results.unpublish(admin, 'quiz', 'GA')).publish.published).toBe(false);
      expect(published()).toBeNull();
    });

    it('locks the group’s times and schedule, and no other group’s', async () => {
      seed({ written: true, groups: ['GA', 'GB'] });
      closed();
      await results.publish(ana, 'quiz', 'GA');
      const schedule = (classGroupIds: string[], closesAt = '2027-01-10T18:00') =>
        teacher.schedule(ana, 'quiz', { classGroupIds, opensAt: '2027-01-10T08:00', closesAt });
      const locked = conflict('Los resultados de este grupo ya están publicados; no puedes cambiar su horario');
      await expect(schedule(['GA'])).rejects.toMatchObject(locked);
      await expect(schedule(['GB', 'GA'])).rejects.toMatchObject(locked);
      await expect(teacher.unschedule(admin, 'quiz', 'GA')).rejects.toMatchObject(
        conflict('Los resultados de este grupo ya están publicados; no puedes quitar su horario'),
      );
      const changed = await schedule(['GB']);
      expect(changed.groups.map((g) => [g.id, g.schedule?.state, g.schedule?.published])).toEqual([
        ['GA', 'PUBLISHED', true],
        ['GB', 'OPEN', false],
      ]);
      await results.unpublish(admin, 'quiz', 'GA');
      await expect(schedule(['GA'])).resolves.toMatchObject({ state: 'OPEN' });
    });

    it('makes the quiz published once every group is, in the list and the detail', async () => {
      seed({ written: true, groups: ['GA', 'GB'] });
      closed();
      const states = async () => [
        (await teacher.findOne(ana, 'quiz')).state,
        (await teacher.findAll(ana, {} as never)).data[0].state,
      ];
      await results.publish(ana, 'quiz', 'GA');
      expect(await states()).toEqual(['CLOSED', 'CLOSED']);
      await results.publish(ana, 'quiz', 'GB');
      expect(await states()).toEqual(['PUBLISHED', 'PUBLISHED']);
    });
  });

  describe('the choice of showing the right answers', () => {
    it('is on unless turned off, changes once started, and a copy keeps it', async () => {
      const quiz = await teacher.create(ana, { title: 'T', courseId: 'C1' });
      expect(quiz.showAnswers).toBe(true);
      const off = await teacher.create(ana, { title: 'T', courseId: 'C1', showAnswers: false });
      expect(off.showAnswers).toBe(false);
      expect((await teacher.copy(ana, off.id, { title: 'C', courseId: 'C1' })).showAnswers).toBe(false);
      seed();
      await students.start(sara, 'quiz');
      expect((await teacher.update(ana, 'quiz', { showAnswers: false })).showAnswers).toBe(false);
    });
  });

  describe('access (BR .19)', () => {
    it('is the course’s teacher’s and the administrator’s; anyone else finds no quiz', async () => {
      seed({ written: true });
      const id = (await handIn(RIGHT)).attempt?.id as string;
      closed();
      for (const user of [beto, otherAdmin, guardian, bruno]) {
        for (const call of [
          () => results.results(user, 'quiz'),
          () => results.attempt(user, 'quiz', id),
          () => results.publish(user, 'quiz', 'GA'),
          () => results.unpublish(user, 'quiz', 'GA'),
        ]) {
          await expect(call()).rejects.toMatchObject(notFound());
        }
      }
      expect(store.rows().schedules[0].resultsPublishedAt).toBeUndefined();
      await expect(results.results(admin, 'quiz')).resolves.toMatchObject({ classGroupId: 'GA' });
    });

    it('doesn’t open an attempt of another quiz through one of the caller’s', async () => {
      seed();
      const id = (await handIn(RIGHT)).attempt?.id as string;
      store.seed({ id: 'other' });
      await expect(results.attempt(ana, 'other', id)).rejects.toMatchObject(notFound());
    });
  });
});
