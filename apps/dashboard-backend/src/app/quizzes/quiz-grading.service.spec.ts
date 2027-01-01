jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { QuizDeadlinesService } from './quiz-deadlines.service';
import { QuizGradingService } from './quiz-grading.service';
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
const eva = session('u-exempt', 'STUDENT');
const bruno = session('u-student-b', 'STUDENT');

const refused = (status: number, message: string, more: object = {}) => ({
  status,
  response: expect.objectContaining({ message, ...more }),
});
const notFound = refused(404, 'Quiz no encontrado');
const CHANGED = refused(409, 'Esta respuesta cambió mientras la calificabas; revisa los puntos antes de guardar', {
  code: 'QUIZ_ANSWER_CHANGED',
});
const REASON = refused(400, 'Escribe el motivo del cambio, entre 3 y 300 caracteres', { code: 'QUIZ_REASON_REQUIRED' });

describe('grading written answers and the answer key (ACA-004-S06)', () => {
  let store: ReturnType<typeof quizStore>;
  let students: StudentQuizzesService;
  let teacher: QuizzesService;
  let results: QuizResultsService;
  let grading: QuizGradingService;
  let job: QuizDeadlinesService;
  let now: Date;
  const clock = { now: () => now };

  beforeEach(() => {
    store = quizStore();
    now = at('2027-01-10T14:00:00Z');
    students = new StudentQuizzesService(store.prisma, clock);
    teacher = new QuizzesService(store.prisma, clock);
    results = new QuizResultsService(store.prisma, clock);
    grading = new QuizGradingService(store.prisma, clock);
    job = new QuizDeadlinesService(store.prisma, clock);
  });

  /**
   * A quiz of C1 for 7° A: a single choice, a multiple choice and, if `written`, two written questions,
   * each worth 2.
   */
  const seed = ({ written = true, showAnswers = true, groups = ['GA'] } = {}) => {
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
    if (written) {
      question('why', 'TEXT', 2, [], 0);
      question('how', 'TEXT', 3, [], 0);
    }
    for (const classGroupId of groups)
      store.seedSchedule({ quizId: 'quiz', classGroupId, opensAt: OPENS, closesAt: CLOSES });
  };

  const handIn = async (answers: Record<string, object>, user = sara) => {
    const { attempt } = await students.start(user, 'quiz');
    for (const [question, input] of Object.entries(answers)) {
      await students.saveAnswer(user, attempt?.id as string, question, input);
    }
    await students.submit(user, attempt?.id as string);
    return attempt?.id as string;
  };
  const ONE = { one: { optionIds: ['one-0'] } };
  const WRITTEN = { ...ONE, why: { text: 'porque sí' }, how: { text: 'así' } };
  /** Eva, of 7° A too, once let into the course. */
  const enrollEva = () => (store.rows().enrollments[2].excluded = false);

  const attempts = () => store.rows().attempts;
  const revisions = () => store.rows().revisions;
  const answerOf = (question: string, studentId = 's-sara') => {
    const attempt = attempts().find((a) => a.studentId === studentId);
    return store.rows().answers.find((a) => a.attemptId === attempt?.id && a.questionId === question)!;
  };
  const versionOf = async (question: string, studentId = 's-sara') => {
    const attempt = attempts().find((a) => a.studentId === studentId)!;
    const detail = await results.attempt(ana, 'quiz', attempt.id);
    return detail.questions.find((q) => q.id === question)!.version as string;
  };
  const grade = async (question: string, points: number, more: object = {}, user = ana, studentId = 's-sara') =>
    grading.grade(user, answerOf(question, studentId).id, {
      points,
      version: await versionOf(question, studentId),
      ...more,
    });
  const closed = () => (now = after(CLOSES, 60_000));
  const read = (user = sara) => students.findOne(user, 'quiz');
  const publish = async () => {
    closed();
    await results.publish(ana, 'quiz', 'GA');
  };

  describe('the page to grade from (FR-ACA-004.14)', () => {
    it('gives the written answers of a group, question by question, students in the order of the results', async () => {
      seed({ groups: ['GB', 'GA'] });
      enrollEva();
      await handIn(WRITTEN);
      // Eva leaves the second written question blank.
      await handIn({ why: { text: 'no sé' } }, eva);

      const page = await grading.toGrade(ana, 'quiz');
      expect(page).toMatchObject({
        groups: [
          { id: 'GA', name: '7° A' },
          { id: 'GB', name: '7° B' },
        ],
        classGroupId: 'GA',
        leftToGrade: 3,
        questionId: 'why',
      });
      expect(page.questions).toEqual([
        { id: 'why', number: 3, text: '<p>why</p>', points: 2, answers: 2, leftToGrade: 2 },
        { id: 'how', number: 4, text: '<p>how</p>', points: 2, answers: 1, leftToGrade: 1 },
      ]);
      expect(page.answers.map((a) => a.reasonRequired)).toEqual([false, false]);
      expect(page.answers.map((a) => [a.student.firstName, a.text, a.points, a.comment, a.gradedBy])).toEqual([
        ['Eva', 'no sé', null, null, null],
        ['Sara', 'porque sí', null, null, null],
      ]);

      await grade('why', 1);
      await grade('why', 2, {}, ana, 's-exempt');
      // The first question with something left, unless one is asked for.
      expect((await grading.toGrade(ana, 'quiz', 'GA')).questionId).toBe('how');
      const asked = await grading.toGrade(ana, 'quiz', 'GA', 'why');
      expect(asked.answers.map((a) => [a.points, a.gradedBy, a.gradedAt])).toEqual([
        [2, 'Ana Ríos', now],
        [1, 'Ana Ríos', now],
      ]);
      await grade('how', 0);
      expect(await grading.toGrade(ana, 'quiz')).toMatchObject({ questionId: 'why', leftToGrade: 0 });
      expect(await grading.toGrade(ana, 'quiz', 'GB')).toMatchObject({
        classGroupId: 'GB',
        answers: [],
        leftToGrade: 0,
      });
    });

    it('has only what was handed in, the time run out included, while the group is open', async () => {
      seed();
      const { attempt } = await students.start(sara, 'quiz');
      await students.saveAnswer(sara, attempt!.id, 'why', { text: 'a medias' });
      expect(await grading.toGrade(ana, 'quiz')).toMatchObject({ leftToGrade: 0, answers: [] });
      attempts()[0].deadlineAt = after(now, -60_000);
      expect(await grading.toGrade(ana, 'quiz')).toMatchObject({ leftToGrade: 1, answers: [{ text: 'a medias' }] });
    });

    it('has nothing without written questions or schedules, and no closed question to ask for', async () => {
      seed({ written: false });
      expect(await grading.toGrade(ana, 'quiz')).toMatchObject({ questions: [], questionId: null, answers: [] });
      await expect(grading.toGrade(ana, 'quiz', 'GA', 'one')).rejects.toMatchObject(notFound);
      store.seed({ id: 'draft' });
      expect(await grading.toGrade(ana, 'draft')).toMatchObject({ groups: [], classGroupId: null, answers: [] });
      await expect(grading.toGrade(ana, 'quiz', 'GB')).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('the points of an answer (FR-ACA-004.16, BR .12)', () => {
    beforeEach(async () => {
      seed();
      await handIn(WRITTEN);
    });

    it('works out the score once nothing waits, keeping each change', async () => {
      expect(await grade('why', 1.5, { comment: '  Bien\nvisto ' })).toMatchObject({
        points: 1.5,
        comment: 'Bien\nvisto',
        score: null,
        gradedBy: 'Ana Ríos',
        leftToGrade: { question: 0, group: 1 },
      });
      expect((await results.results(ana, 'quiz')).totals.leftToGrade).toBe(1);
      expect(await grade('how', 2)).toMatchObject({ score: 5.5, leftToGrade: { question: 0, group: 0 } });
      expect(await results.results(ana, 'quiz')).toMatchObject({ average: 5.5, totals: { leftToGrade: 0 } });

      now = after(now, 60_000);
      expect(await grade('why', 0.5, {}, admin)).toMatchObject({ score: 4.5, gradedBy: 'Aldo Mena' });
      // A closed question, graded automatically, too.
      expect(await grade('one', 1)).toMatchObject({ score: 3.5, leftToGrade: { question: 0, group: 0 } });
      expect(revisions().map((r) => [r.previous, r.points, r.reason, r.authorId])).toEqual([
        [null, 1.5, null, 'u-ana'],
        [null, 2, null, 'u-ana'],
        [1.5, 0.5, null, 'u-admin'],
        [2, 1, null, 'u-ana'],
      ]);
      const detail = await results.attempt(ana, 'quiz', attempts()[0].id);
      expect(detail).toMatchObject({ score: 3.5, reasonRequired: false });
      expect(detail.questions[2]).toMatchObject({
        answerId: answerOf('why').id,
        earned: 0.5,
        comment: 'Bien\nvisto',
        gradedByHand: true,
        gradedBy: 'Aldo Mena',
        gradedAt: now,
        history: [
          { previous: 1.5, points: 0.5, reason: null, author: 'Aldo Mena', createdAt: now },
          { previous: null, points: 1.5, reason: null, author: 'Ana Ríos' },
        ],
      });
      expect(detail.questions[1]).toMatchObject({ answerId: null, version: null, gradedByHand: false, history: [] });
    });

    it('writes nothing for the same points and comment, and no revision for a comment alone', async () => {
      await grade('why', 1, { comment: 'Bien' });
      const writes = store.writes.length;
      const first = answerOf('why').gradedAt;
      now = after(now, 60_000);
      await grade('why', 1, { comment: 'Bien' });
      await grade('why', 1);
      await grade('one', 2);
      expect(store.writes).toHaveLength(writes);

      expect(await grade('one', 2, { comment: 'Muy bien' })).toMatchObject({ gradedAt: null, gradedBy: null });
      expect(await grade('why', 1, { comment: '  ' })).toMatchObject({ comment: null, gradedAt: first });
      expect(revisions()).toHaveLength(1);
    });

    it('refuses points out of range or with two decimals', async () => {
      for (const points of [-0.5, 2.1, 1.25, Number.NaN]) {
        await expect(grade('why', points)).rejects.toMatchObject(
          refused(400, 'Los puntos van de 0 a 2, con un decimal como máximo'),
        );
      }
      expect(revisions()).toEqual([]);
      for (const points of [0, 0.1, 1.9, 2]) await expect(grade('why', points)).resolves.toMatchObject({ points });
    });

    it('tells the second of two that the answer changed, and writes nothing', async () => {
      const version = await versionOf('why');
      const id = answerOf('why').id;
      const first = await grading.grade(ana, id, { points: 1, version });
      await expect(grading.grade(admin, id, { points: 2, version })).rejects.toMatchObject(CHANGED);
      expect(answerOf('why').points).toBe(1);
      expect(first.version).not.toBe(version);
      await expect(grading.grade(admin, id, { points: 2, version: first.version })).resolves.toMatchObject({
        points: 2,
      });
    });

    it('asks for a reason once the results are published, only to change points', async () => {
      await grade('why', 1);
      await grade('how', 1);
      await publish();
      expect((await grading.toGrade(ana, 'quiz')).answers[0].reasonRequired).toBe(true);
      expect((await results.attempt(ana, 'quiz', attempts()[0].id)).reasonRequired).toBe(true);
      for (const reason of [undefined, null, '', '  ab  ', 'a'.repeat(301)]) {
        await expect(grade('why', 2, { reason })).rejects.toMatchObject(REASON);
      }
      expect(answerOf('why').points).toBe(1);
      await grade('why', 1, { comment: 'Sin motivo' });
      await grade('why', 2, { reason: '  Lo leí otra vez ' });
      expect(revisions()[revisions().length - 1]).toMatchObject({ previous: 1, points: 2, reason: 'Lo leí otra vez' });
      // The student's score is the new one at once, and the results stay published.
      expect((await read()).result).toMatchObject({ status: 'SCORED', score: 5 });

      await results.unpublish(admin, 'quiz', 'GA');
      await expect(grade('why', 1)).resolves.toMatchObject({ score: 4 });
    });

    it('asks for a reason at once without written questions', async () => {
      store = quizStore();
      students = new StudentQuizzesService(store.prisma, clock);
      grading = new QuizGradingService(store.prisma, clock);
      results = new QuizResultsService(store.prisma, clock);
      seed({ written: false });
      await handIn(ONE);
      await expect(grade('one', 1)).rejects.toMatchObject(REASON);
      await expect(grade('one', 1, { reason: 'Se equivocó al marcar' })).resolves.toMatchObject({ score: 1 });
    });

    it('lets the group be published once every answer is graded', async () => {
      closed();
      await grade('why', 1);
      expect((await results.results(ana, 'quiz')).publish).toMatchObject({
        canPublish: false,
        reasons: ['LEFT_TO_GRADE'],
      });
      await grade('how', 1);
      expect((await results.results(ana, 'quiz')).publish).toMatchObject({ canPublish: true, reasons: [] });
    });

    it('is refused while the student is answering, and grades the closed ones of a time run out first', async () => {
      enrollEva();
      const { attempt } = await students.start(eva, 'quiz');
      await students.saveAnswer(eva, attempt!.id, 'one', { optionIds: ['one-1'] });
      const id = answerOf('one', 's-exempt').id;
      await expect(grading.grade(ana, id, { points: 1, version: 'x' })).rejects.toMatchObject(
        refused(409, 'El estudiante todavía está respondiendo; verás sus respuestas cuando entregue'),
      );
      attempts()[1].deadlineAt = after(now, -60_000);
      await expect(grading.grade(ana, id, { points: 1, version: 'x' })).rejects.toMatchObject(CHANGED);
      expect(attempts()[1]).toMatchObject({ autoSubmitted: true, score: 0 });
      await job.handInOutOfTime();
      await expect(
        grading.grade(ana, id, { points: 1, version: await versionOf('one', 's-exempt') }),
      ).resolves.toMatchObject({ score: 1 });
    });
  });

  describe('a question without an answer (BR .10)', () => {
    const UNANSWERED = refused(409, 'El estudiante no respondió esta pregunta');

    it('has nothing to grade, for a blank written answer or a closed one with no option chosen', async () => {
      seed();
      const attemptId = await handIn({ why: { text: 'porque sí' } });
      // Saving an emptied answer removes its row; a row that is there all the same counts as none.
      store
        .rows()
        .answers.push(
          { id: 'blank', attemptId, questionId: 'how', text: '   ', optionIds: [], points: 0 },
          { id: 'none-chosen', attemptId, questionId: 'one', text: null, optionIds: [], points: 0 },
        );
      const writes = store.writes.length;
      for (const id of ['blank', 'none-chosen']) {
        await expect(grading.grade(ana, id, { points: 1, version: 'x' })).rejects.toMatchObject(UNANSWERED);
      }
      expect(store.writes).toHaveLength(writes);
      const { questions } = await results.attempt(ana, 'quiz', attemptId);
      expect(questions.map((q) => [q.id, q.answerId, q.version])).toEqual([
        ['one', null, null],
        ['many', null, null],
        ['why', expect.any(String), expect.any(String)],
        ['how', null, null],
      ]);
    });
  });

  describe('the answer key (FR-ACA-004.16, BR .12)', () => {
    const effect = (correctOptionIds: string[], question = 'one', user = ana) =>
      grading.previewKey(user, 'quiz', question, { correctOptionIds });
    const correct = (correctOptionIds: string[], more: object = {}, question = 'one') =>
      grading.correctKey(ana, 'quiz', question, { correctOptionIds, ...more });
    const key = () =>
      store
        .rows()
        .options.filter((o) => o.questionId === 'one' && o.isCorrect)
        .map((o) => o.id);
    const scores = () => attempts().map((a) => a.score);

    /** Sara (7° A) chose the first option and Beto (7° B) the second. */
    const two = async (written = false) => {
      seed({ written, groups: ['GA', 'GB'] });
      await handIn(ONE);
      await handIn({ one: { optionIds: ['one-1'] } }, bruno);
    };

    it('tells what would change, and grades every group again, keeping a record', async () => {
      await two(true);
      const writes = store.writes.length;
      const expected = { changed: 2, up: 1, down: 1, keptByHand: 0, reasonRequired: false };
      expect(await effect(['one-1'])).toEqual(expected);
      expect(store.writes).toHaveLength(writes);
      expect(await correct(['one-1'])).toEqual(expected);
      expect(key()).toEqual(['one-1']);
      expect(
        store
          .rows()
          .answers.filter((a) => a.questionId === 'one')
          .map((a) => a.points),
      ).toEqual([0, 2]);
      expect(scores()).toEqual([0, 2]);
      expect(revisions().map((r) => [r.previous, r.points, r.reason, r.authorId])).toEqual([
        [2, 0, null, 'u-ana'],
        [0, 2, null, 'u-ana'],
      ]);
      // What is handed in later is graded with the new key.
      enrollEva();
      await handIn({ one: { optionIds: ['one-1'] } }, eva);
      expect(answerOf('one', 's-exempt').points).toBe(2);
    });

    it('keeps the points set by hand, now and later', async () => {
      await two();
      await grade('one', 1.5, { reason: 'Casi la tenía' });
      expect(await effect(['one-1'])).toMatchObject({ changed: 1, up: 1, down: 0, keptByHand: 1 });
      await correct(['one-1'], { reason: 'Marqué la que no era' });
      await correct(['one-0'], { reason: 'Era la primera' });
      expect(answerOf('one').points).toBe(1.5);
      expect(answerOf('one', 's-beto').points).toBe(0);
      expect(scores()).toEqual([1.5, 0]);
    });

    it('writes nothing when nothing changes', async () => {
      await two();
      const writes = store.writes.length;
      expect(await correct(['one-0'])).toEqual({ changed: 0, up: 0, down: 0, keptByHand: 0, reasonRequired: false });
      expect(store.writes).toHaveLength(writes);
    });

    it('asks for a reason once a student can see a score, and keeps it', async () => {
      await two();
      expect(await effect(['one-1'])).toMatchObject({ reasonRequired: true });
      for (const reason of [undefined, 'ab', 'a'.repeat(301)]) {
        await expect(correct(['one-1'], { reason })).rejects.toMatchObject(REASON);
      }
      expect(key()).toEqual(['one-0']);
      expect(scores()).toEqual([2, 0]);
      await correct(['one-1'], { reason: ' La correcta era otra ' });
      expect(revisions()[0]).toMatchObject({ reason: 'La correcta era otra' });
      expect((await read()).result).toMatchObject({ score: 0 });
    });

    it('asks for one with written questions only once a group that handed in is published', async () => {
      await two(true);
      expect(await effect(['one-1'])).toMatchObject({ reasonRequired: false });
      closed();
      await results.publish(ana, 'quiz', 'GB');
      expect(await effect(['one-1'])).toMatchObject({ reasonRequired: true });
      await expect(correct(['one-1'])).rejects.toMatchObject(REASON);
    });

    it('asks for no reason when nobody’s points change, though scores are seen', async () => {
      seed({ written: false });
      await handIn({ many: { optionIds: ['many-1'] } });
      const none = { changed: 0, up: 0, down: 0, keptByHand: 0, reasonRequired: false };
      expect(await effect(['many-0'], 'many')).toEqual(none);
      expect(await correct(['many-0'], {}, 'many')).toEqual(none);
      expect(
        store
          .rows()
          .options.filter((o) => o.questionId === 'many' && o.isCorrect)
          .map((o) => o.id),
      ).toEqual(['many-0']);
      expect(revisions()).toEqual([]);
    });

    it('asks for none when the points that change are all of students who can’t see their score', async () => {
      await two(true);
      closed();
      await results.publish(ana, 'quiz', 'GB');
      // Sara, of the group still to be published, chose the only option whose points change.
      await grade('one', 1, { reason: 'Media respuesta' }, ana, 's-beto');
      expect(await effect(['one-1'])).toMatchObject({ changed: 1, keptByHand: 1, reasonRequired: false });
      await expect(correct(['one-1'])).resolves.toMatchObject({ changed: 1, reasonRequired: false });
    });

    it('takes a multiple choice with several, and the unanswered stay at 0', async () => {
      seed({ written: false });
      await handIn({ many: { optionIds: ['many-1'] } });
      await correct(['many-1'], { reason: 'Solo la segunda' }, 'many');
      expect(scores()).toEqual([2]);
      await correct(['one-1'], { reason: 'La segunda' });
      expect(scores()).toEqual([2]);
    });

    it('works on a quiz with no attempts, and the quiz itself still refuses its questions once started', async () => {
      seed({ written: false });
      expect(await correct(['one-1'])).toEqual({ changed: 0, up: 0, down: 0, keptByHand: 0, reasonRequired: false });
      expect(key()).toEqual(['one-1']);
      await students.start(sara, 'quiz');
      const { questions } = await teacher.findOne(ana, 'quiz');
      questions[0].options[0].isCorrect = true;
      questions[0].options[1].isCorrect = false;
      await expect(teacher.update(ana, 'quiz', { questions })).rejects.toMatchObject({ status: 409 });
      await expect(correct(['one-0'])).resolves.toMatchObject({ reasonRequired: false });
    });

    it.each([
      [[], 'one', 'Marca al menos una opción correcta'],
      [['one-0', 'one-1'], 'one', 'Esta pregunta admite una sola opción correcta'],
      [['many-0'], 'one', 'Una opción está repetida o no es de esta pregunta'],
      [['many-0', 'many-0'], 'many', 'Una opción está repetida o no es de esta pregunta'],
      [['one-0'], 'why', 'Una pregunta escrita no tiene respuestas correctas'],
    ])('refuses the key %j of %s', async (ids, question, message) => {
      seed();
      await expect(effect(ids, question)).rejects.toMatchObject(refused(400, message));
      await expect(correct(ids, {}, question)).rejects.toMatchObject(refused(400, message));
      expect(store.writes).toEqual([]);
    });
  });

  describe('what the student reads (BR .11, .14)', () => {
    const SECRET = /isCorrect|earned|comment|review|written/;
    const everything = async () =>
      JSON.stringify([await students.findAll(sara), await read(), await students.submit(sara, attempts()[0].id)]);
    const hidden = async () => {
      store.selects.length = 0;
      expect(await everything()).not.toMatch(SECRET);
      expect(JSON.stringify(store.selects)).not.toMatch(/isCorrect|comment/);
    };
    const graded = async (showAnswers: boolean) => {
      seed({ showAnswers, groups: ['GA', 'GB'] });
      store.rows().schedules[1].closesAt = after(CLOSES, 3_600_000);
      await handIn({ ...ONE, why: { text: 'porque sí' } });
      await grade('why', 1.5, { comment: 'Casi' });
    };

    it('gets the comments with the right answers, and nothing before', async () => {
      await graded(true);
      await hidden();
      await publish();
      expect((await read()).result).toEqual({ status: 'SCORED', score: 3.5, answers: 'LATER' });
      await hidden();
      now = after(CLOSES, 3_660_000);
      const shown = await read();
      expect(shown.review?.map((q) => [q.id, q.earned, q.comment])).toEqual([
        ['one', 2, null],
        ['many', 0, null],
        ['why', 1.5, 'Casi'],
        ['how', 0, null],
      ]);
      expect(shown).not.toHaveProperty('written');
      expect(JSON.stringify(await students.findAll(sara))).not.toMatch(SECRET);
    });

    it('gets only their written answers when the teacher turned the right answers off', async () => {
      await graded(false);
      await hidden();
      await publish();
      expect((await read()).result).toEqual({ status: 'SCORED', score: 3.5, answers: 'NEVER' });
      // The other group is still open.
      await hidden();
      now = after(CLOSES, 3_660_000);
      store.selects.length = 0;
      const shown = await read();
      expect(shown).not.toHaveProperty('review');
      expect(shown.written).toEqual([
        { id: 'why', number: 3, text: '<p>why</p>', points: 2, answerText: 'porque sí', earned: 1.5, comment: 'Casi' },
        { id: 'how', number: 4, text: '<p>how</p>', points: 2, answerText: null, earned: 0, comment: null },
      ]);
      expect(JSON.stringify(shown)).not.toMatch(/isCorrect|<p>one/);
      expect(JSON.stringify(store.selects)).not.toContain('isCorrect');
      expect(JSON.stringify(await students.findAll(sara))).not.toMatch(SECRET);
      await results.unpublish(admin, 'quiz', 'GA');
      await hidden();
    });

    it('gets no written answers without written questions', async () => {
      seed({ written: false, showAnswers: false });
      await handIn(ONE);
      closed();
      expect(await everything()).not.toMatch(SECRET);
    });
  });

  describe('access (BR .19)', () => {
    it('is the course’s teacher’s and the administrator’s; anyone else finds no quiz', async () => {
      seed();
      await handIn(WRITTEN);
      const id = answerOf('why').id;
      const version = await versionOf('why');
      const body = { correctOptionIds: ['one-1'] };
      const writes = store.writes.length;
      for (const user of [beto, otherAdmin, guardian, sara, bruno]) {
        for (const call of [
          () => grading.toGrade(user, 'quiz'),
          () => grading.grade(user, id, { points: 1, version }),
          () => grading.previewKey(user, 'quiz', 'one', body),
          () => grading.correctKey(user, 'quiz', 'one', body),
        ]) {
          await expect(call()).rejects.toMatchObject(notFound);
        }
      }
      expect(store.writes).toHaveLength(writes);
      await expect(grading.grade(admin, id, { points: 1, version })).resolves.toMatchObject({ points: 1 });
    });

    it('finds no answer or question that isn’t there, or of another quiz', async () => {
      seed();
      store.seed({ id: 'other' });
      await expect(grading.grade(ana, 'none', { points: 1, version: 'x' })).rejects.toMatchObject(notFound);
      await expect(grading.previewKey(ana, 'other', 'one', { correctOptionIds: ['one-0'] })).rejects.toMatchObject(
        notFound,
      );
      await expect(grading.correctKey(ana, 'other', 'one', { correctOptionIds: ['one-0'] })).rejects.toMatchObject(
        notFound,
      );
    });
  });
});
