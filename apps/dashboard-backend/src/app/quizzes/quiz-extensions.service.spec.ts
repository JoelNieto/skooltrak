jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { notificationText } from '@/shared/notification-texts';
import { QuizDeadlinesService } from './quiz-deadlines.service';
import { QuizExtensionInput } from './dto/quiz.input';
import { QuizExtensionsService } from './quiz-extensions.service';
import { QuizGradebookService } from './quiz-gradebook.service';
import { QuizGradingService } from './quiz-grading.service';
import { QuizResultsService } from './quiz-results.service';
import { admin, ana, beto, otherAdmin, quizStore, session, student } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

/** School SCH1 is in Panama, UTC-5. */
const OPENS = new Date('2027-01-10T13:00:00Z');
const CLOSES = new Date('2027-01-10T15:00:00Z');
const at = (iso: string) => new Date(iso);
const after = (date: Date, ms: number) => new Date(date.getTime() + ms);
/** The next day at 10:00 in Panama. */
const TOMORROW = '2027-01-11T10:00';
const TOMORROW_AT = at('2027-01-11T15:00:00Z');

const sara = student;
const bruno = session('u-student-b', 'STUDENT');
const refused = (status: number, message: string) => ({ status, response: expect.objectContaining({ message }) });

describe('another chance or more time for one student (ACA-004-S09) @FR-ACA-004.22', () => {
  let store: ReturnType<typeof quizStore>;
  let students: StudentQuizzesService;
  let teacher: QuizzesService;
  let results: QuizResultsService;
  let grading: QuizGradingService;
  let extensions: QuizExtensionsService;
  let job: QuizDeadlinesService;
  let now: Date;
  const clock = { now: () => now };

  /** A quiz of C1 with a single choice and, if `written`, a written question; for 7° A and 7° B. */
  const seed = ({ written = false, limit = null as number | null, groups = ['GA', 'GB'] } = {}) => {
    store.seed({ id: 'quiz', title: 'Fracciones', timeLimitMinutes: limit });
    store.seedQuestion(
      { id: 'one', quizId: 'quiz', type: 'SINGLE_CHOICE', question: '<p>a</p>', points: 2, position: 0 },
      [
        { id: 'right', option: 'sí', isCorrect: true, position: 0 },
        { id: 'wrong', option: 'no', isCorrect: false, position: 1 },
      ],
    );
    if (written) {
      store.seedQuestion({ id: 'why', quizId: 'quiz', type: 'TEXT', question: '<p>b</p>', points: 2, position: 1 });
    }
    for (const classGroupId of groups) {
      store.seedSchedule({ quizId: 'quiz', classGroupId, opensAt: OPENS, closesAt: CLOSES });
    }
  };

  beforeEach(() => {
    store = quizStore();
    now = at('2027-01-10T14:00:00Z');
    students = new StudentQuizzesService(store.prisma, clock);
    teacher = new QuizzesService(store.prisma, clock);
    results = new QuizResultsService(store.prisma, clock);
    grading = new QuizGradingService(store.prisma, clock);
    extensions = new QuizExtensionsService(store.prisma, results, clock);
    job = new QuizDeadlinesService(store.prisma, clock);
  });

  const give = (change: Partial<QuizExtensionInput> = {}, user = ana) =>
    extensions.give(user, 'quiz', {
      classGroupId: 'GA',
      studentId: 's-sara',
      number: 1,
      closesAt: TOMORROW,
      extraMinutes: 0,
      reason: 'Estaba enferma',
      ...change,
    });
  const closed = () => (now = after(CLOSES, 60_000));
  const attempts = () => store.rows().attempts;
  const saved = () => store.rows().extensions;
  const read = (user = sara) => students.findOne(user, 'quiz');
  const take = async (option = 'right', user = sara, text?: string) => {
    const { attempt } = await students.start(user, 'quiz');
    await students.saveAnswer(user, attempt!.id, 'one', { optionIds: [option] });
    if (text) await students.saveAnswer(user, attempt!.id, 'why', { text });
    return students.submit(user, attempt!.id);
  };
  const row = async (studentId = 's-sara', group = 'GA') =>
    (await results.results(ana, 'quiz', group)).students.find((s) => s.studentId === studentId)!;
  const told = (recipientId = 'u-student') => store.rows().notifications.filter((n) => n.recipientId === recipientId);

  describe('giving it', () => {
    it('opens a closed quiz for that student alone, and tells them without the reason', async () => {
      seed();
      closed();
      expect(await read()).toMatchObject({ status: 'MISSED', extended: false });

      const page = await give();

      expect(page.students.find((s) => s.studentId === 's-sara')).toMatchObject({
        status: 'NOT_STARTED',
        attemptNumber: 0,
        nextNumber: 1,
        closesAt: TOMORROW_AT,
        extension: {
          number: 1,
          closesAt: TOMORROW_AT,
          extraMinutes: 0,
          reason: 'Estaba enferma',
          author: 'Ana Ríos',
          used: false,
        },
        earlier: [],
      });
      expect(await read()).toMatchObject({ status: 'OPEN', closesAt: TOMORROW_AT, extended: true, newChance: false });
      expect(await read(bruno)).toMatchObject({ status: 'MISSED', closesAt: CLOSES, extended: false });
      expect(told()).toMatchObject([
        {
          type: 'QUIZ_MORE_TIME',
          title: 'Más tiempo para «Fracciones»',
          quizScheduleId: 'quiz-GA',
          link: '/quizzes/quiz/take?org=org-1',
        },
      ]);
      expect(told()[0].message.replace(/\s/g, ' ')).toBe(
        'Matemáticas 7. Puedes entregarlo hasta lun, 11 ene, 10:00 a. m.',
      );
      expect(notificationText(told()[0], 'en').message.replace(/\s/g, ' ')).toBe(
        'Matemáticas 7. You can hand it in until Mon, Jan 11, 10:00 AM.',
      );
      expect(JSON.stringify([told(), await read(), await students.findAll(sara)])).not.toContain('enferma');

      now = at('2027-01-11T14:00:00Z');
      expect((await read()).status).toBe('OPEN');
      expect((await students.start(sara, 'quiz')).attempt).toMatchObject({ deadlineAt: TOMORROW_AT });
      await expect(students.start(bruno, 'quiz')).rejects.toMatchObject(refused(409, 'Este quiz ya cerró'));
    });

    it('adds minutes before the start to that student alone @BR-ACA-004.8', async () => {
      seed({ limit: 20 });
      await give({ closesAt: null, extraMinutes: 10 });
      expect(await read()).toMatchObject({ timeLimitMinutes: 30, extended: true, closesAt: CLOSES });
      expect(told()[0].message.replace(/\s/g, ' ')).toBe(
        'Matemáticas 7. Puedes entregarlo hasta dom, 10 ene, 10:00 a. m. Tienes 30 minutos desde que comienzas.',
      );
      expect((await students.start(sara, 'quiz')).attempt!.deadlineAt).toEqual(after(now, 30 * 60_000));
      expect((await students.start(bruno, 'quiz')).attempt!.deadlineAt).toEqual(after(now, 20 * 60_000));
    });

    it('goes on from where it was for who is answering, keeping the answers', async () => {
      seed({ limit: 20 });
      const { attempt } = await students.start(sara, 'quiz');
      await students.saveAnswer(sara, attempt!.id, 'one', { optionIds: ['right'] });
      now = after(now, 15 * 60_000);

      await give({ closesAt: null, extraMinutes: 10 });

      expect(await read()).toMatchObject({
        status: 'IN_PROGRESS',
        timeLimitMinutes: 30,
        attempt: { startedAt: attempt!.startedAt, deadlineAt: after(attempt!.startedAt, 30 * 60_000) },
        answers: [{ questionId: 'one', optionIds: ['right'] }],
      });
      expect(told()[0].type).toBe('QUIZ_MORE_TIME');

      // Less than what they have now.
      await expect(give({ closesAt: null, extraMinutes: 5 })).rejects.toMatchObject(
        refused(409, 'El estudiante quedaría con menos tiempo del que tiene'),
      );
      expect(saved()).toMatchObject([{ extraMinutes: 10 }]);
    });

    it('doesn’t bring back an attempt whose time ran out, and says what the teacher saw is old', async () => {
      seed({ limit: 20 });
      await students.start(sara, 'quiz');
      now = after(now, 20 * 60_000 + 10_001);

      await expect(give({ closesAt: null, extraMinutes: 30 })).rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({ code: 'QUIZ_EXTENSION_CHANGED' }),
      });
      expect(saved()).toEqual([]);
      await job.handInOutOfTime();
      expect(attempts()[0].submittedAt).toEqual(attempts()[0].deadlineAt);
    });

    it.each([
      [
        'a number that isn’t the one now',
        {},
        { number: 2 },
        409,
        'El estudiante comenzó o entregó mientras tanto; revisa antes de guardar',
      ],
      ['a closing in the past', {}, { closesAt: '2027-01-10T08:00' }, 400, 'El cierre debe ser en el futuro'],
      [
        'a closing before the group’s',
        {},
        { closesAt: '2027-01-10T09:30' },
        400,
        'El cierre no puede ser antes del cierre del grupo',
      ],
      ['a time that doesn’t exist', {}, { closesAt: 'mañana' }, 400, 'La fecha u hora no es válida'],
      [
        'minutes without a limit',
        {},
        { extraMinutes: 5 },
        400,
        'Este quiz no tiene tiempo límite; no hay minutos que añadir',
      ],
      ['nothing', {}, { closesAt: null }, 400, 'Elige un cierre o minutos extra'],
      [
        'the group’s own closing and no minutes',
        {},
        { closesAt: '2027-01-10T10:00' },
        400,
        'Elige un cierre o minutos extra',
      ],
      ['a student of another group', {}, { studentId: 's-beto' }, 404, 'Este estudiante no está en este grupo'],
      [
        'a student who doesn’t take the course',
        {},
        { studentId: 's-exempt' },
        404,
        'Este estudiante no está en este grupo',
      ],
      ['another organization’s student', {}, { studentId: 's-nora' }, 404, 'Este estudiante no está en este grupo'],
      ['a group without a schedule', {}, { classGroupId: 'GX' }, 404, 'Este grupo no tiene un horario para este quiz'],
    ] as [string, object, Partial<QuizExtensionInput>, number, string][])(
      'refuses %s, and saves nothing',
      async (_name, _seed, change, status, message) => {
        seed();
        await expect(give(change)).rejects.toMatchObject(refused(status, message));
        expect(saved()).toEqual([]);
        expect(store.rows().notifications).toEqual([]);
      },
    );

    it('needs a closing of their own once the group has closed', async () => {
      seed({ limit: 20 });
      closed();
      await expect(give({ closesAt: null, extraMinutes: 10 })).rejects.toMatchObject(
        refused(400, 'El grupo ya cerró; elige un cierre para el estudiante'),
      );
    });

    it('is the course staff’s and the administrators’', async () => {
      seed();
      for (const user of [beto, otherAdmin]) {
        await expect(give({}, user)).rejects.toMatchObject(refused(404, 'Quiz no encontrado'));
      }
      await expect(give({}, admin)).resolves.toMatchObject({ classGroupId: 'GA' });
      const [{ id }] = saved();
      await expect(extensions.takeBack(beto, 'quiz', id)).rejects.toMatchObject(refused(404, 'Quiz no encontrado'));
      store.seed({ id: 'other' });
      await expect(extensions.takeBack(ana, 'other', id)).rejects.toMatchObject(
        refused(404, 'Este tiempo extra ya no existe'),
      );
    });

    it('is one per attempt: the last reason, author and closing are kept, and the student is told again', async () => {
      seed();
      await give();
      store.rows().notifications[0].read = true;
      await give({ reason: 'Otro motivo' }, admin);
      // Only the reason changed.
      expect(told()).toMatchObject([{ read: true }]);
      await give({ closesAt: '2027-01-12T10:00' }, admin);
      expect(saved()).toMatchObject([
        { reason: 'Estaba enferma', authorId: 'u-admin', closesAt: at('2027-01-12T15:00:00Z') },
      ]);
      expect(told()).toMatchObject([{ read: false }]);
    });

    it('goes with its notification when taken back, unless the attempt was started', async () => {
      seed();
      closed();
      await give();
      const page = await extensions.takeBack(ana, 'quiz', saved()[0].id);
      expect(page.students.find((s) => s.studentId === 's-sara')).toMatchObject({ status: 'MISSED', extension: null });
      expect([saved(), told()]).toEqual([[], []]);
      expect((await read()).status).toBe('MISSED');

      await give();
      await students.start(sara, 'quiz');
      await expect(extensions.takeBack(ana, 'quiz', saved()[0].id)).rejects.toMatchObject(
        refused(409, 'El estudiante ya comenzó ese intento; ya no puedes quitarlo'),
      );
    });

    it('leaves everything as before when it closes unused', async () => {
      seed();
      closed();
      await give();
      now = after(TOMORROW_AT, 60_000);
      expect(await read()).toMatchObject({ status: 'MISSED', closesAt: CLOSES, extended: false });
      expect((await row()).status).toBe('MISSED');
    });

    it('stays with the student who changes group, and they are listed once', async () => {
      seed();
      await give();
      store.rows().students[0].classGroupId = 'GB';

      expect(await read()).toMatchObject({ status: 'OPEN', closesAt: TOMORROW_AT });
      const listed = async (group: string) =>
        (await results.results(ana, 'quiz', group)).students.filter((s) => s.studentId === 's-sara').length;
      expect([await listed('GA'), await listed('GB')]).toEqual([1, 0]);
      expect((await students.start(sara, 'quiz')).attempt).toBeDefined();
      expect(attempts()[0].scheduleId).toBe('quiz-GA');

      // Unused and over: they are their new group's again.
      store.rows().attempts.length = 0;
      now = after(TOMORROW_AT, 60_000);
      expect([await listed('GA'), await listed('GB')]).toEqual([0, 1]);
    });

    it('shows on the home while it is open', async () => {
      seed();
      closed();
      await give();
      expect((await students.findAll(sara, true)).data).toMatchObject([{ status: 'OPEN', closesAt: TOMORROW_AT }]);
      await take();
      expect((await students.findAll(sara, true)).data).toEqual([]);
    });
  });

  describe('another attempt (BR .9)', () => {
    /** Sara has handed in the first, wrong, and is given the next one. */
    const again = async (options: { written?: boolean } = {}) => {
      seed(options);
      await take('wrong', sara, options.written ? 'porque no' : undefined);
      await give({ number: 2 });
    };

    it('says so before starting, and the earlier attempt counts until then', async () => {
      await again();
      const detail = await read();
      expect(detail).toMatchObject({ status: 'OPEN', newChance: true, previousScore: 0, closesAt: TOMORROW_AT });
      expect([detail.attempt, detail.result, detail.answers, detail.review]).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
      expect(told()[told().length - 1]).toMatchObject({
        type: 'QUIZ_NEW_CHANCE',
        title: 'Otra oportunidad: «Fracciones»',
      });
      expect(notificationText(told()[told().length - 1]!, 'en').message.replace(/\s/g, ' ')).toBe(
        'Matemáticas 7. You can take it again until Mon, Jan 11, 10:00 AM.',
      );
      expect(await row()).toMatchObject({
        status: 'HANDED_IN',
        attemptNumber: 1,
        nextNumber: 2,
        score: 0,
        extension: { number: 2, used: false },
      });
      expect((await results.results(ana, 'quiz')).average).toBe(0);
    });

    it('starts empty and counts from then on, and the earlier one can be read and not graded', async () => {
      await again({ written: true });
      const first = attempts()[0].id;
      expect((await read()).previousScore).toBeNull();

      const started = await students.start(sara, 'quiz');

      expect(started).toMatchObject({ status: 'IN_PROGRESS', newChance: true, answers: [] });
      expect(attempts().map((a) => [a.number, !!a.supersededAt])).toEqual([
        [1, true],
        [2, false],
      ]);
      expect(await students.start(sara, 'quiz')).toMatchObject({ attempt: { id: started.attempt!.id } });
      expect(await row()).toMatchObject({
        status: 'IN_PROGRESS',
        attemptNumber: 2,
        nextNumber: 2,
        score: null,
        extension: { used: true },
        earlier: [{ attemptId: first, number: 1, score: null }],
      });
      expect((await results.results(ana, 'quiz')).totals).toMatchObject({ handedIn: 0, leftToGrade: 0 });
      expect((await grading.toGrade(ana, 'quiz')).answers).toEqual([]);

      const old = await results.attempt(ana, 'quiz', first);
      expect(old).toMatchObject({ number: 1, superseded: true, reasonRequired: false, leftToGrade: 0 });
      expect(old.questions.map((q) => q.answerId)).toEqual([null, null]);
      const written = store.rows().answers.find((a) => a.attemptId === first && a.questionId === 'why')!;
      await expect(grading.grade(ana, written.id, { points: 1, version: 'x' })).rejects.toMatchObject(
        refused(409, 'Un intento posterior reemplazó a este; ya no se califica'),
      );

      await students.saveAnswer(sara, started.attempt!.id, 'one', { optionIds: ['right'] });
      await students.submit(sara, started.attempt!.id);
      expect(await row()).toMatchObject({ status: 'HANDED_IN', answeredCount: 1, earlier: [{ number: 1 }] });
    });

    it('still corrects the key of every attempt, and counts only those that stand', async () => {
      await again();
      await students.start(sara, 'quiz');
      const effect = await grading.previewKey(ana, 'quiz', 'one', { correctOptionIds: ['wrong'] });
      expect(effect).toMatchObject({ changed: 0, reasonRequired: false });
      await grading.correctKey(ana, 'quiz', 'one', { correctOptionIds: ['wrong'] });
      expect(attempts()[0].score).toBe(2);
    });

    it('is not asked of the gradebook as not taken while it can still be answered', async () => {
      seed();
      closed();
      const gradebook = new QuizGradebookService(
        store.prisma,
        { assertCanWriteCourse: async () => undefined } as never,
        clock,
      );
      const notTaken = async () => (await gradebook.gradebook(ana, 'quiz')).notTaken;
      // Sara and Beto.
      expect(await notTaken()).toBe(2);
      await give();
      expect(await notTaken()).toBe(1);
      await students.start(sara, 'quiz');
      expect(await notTaken()).toBe(1);
    });
  });

  describe('what is left in a group they came from', () => {
    /** Sara was given 10 minutes in 7° A, which closed unused, and moved to 7° B, which opens later. */
    const moved = () => {
      seed({ limit: 20 });
      store.seedExtension({ quizId: 'quiz', extraMinutes: 10 });
      store.rows().students[0].classGroupId = 'GB';
      store.rows().schedules.find((s) => s.classGroupId === 'GB')!.closesAt = at('2027-01-10T20:00:00Z');
      now = at('2027-01-10T16:00:00Z');
    };

    it('changes nothing of the attempt they start in the new one, nor of its deadline', async () => {
      moved();
      expect(await read()).toMatchObject({ status: 'OPEN', timeLimitMinutes: 20, extended: false });
      await students.start(sara, 'quiz');
      expect(await read()).toMatchObject({ status: 'IN_PROGRESS', timeLimitMinutes: 20, extended: false });
      expect(await row('s-sara', 'GB')).toMatchObject({ extension: null, closesAt: at('2027-01-10T20:00:00Z') });
      await teacher.schedule(ana, 'quiz', {
        classGroupIds: ['GB'],
        opensAt: '2027-01-10T08:00',
        closesAt: '2027-01-10T17:00',
      });
      expect(attempts()[0].deadlineAt).toEqual(at('2027-01-10T16:20:00Z'));
    });
  });

  describe('who left the course', () => {
    it('can’t be given a way in, unless they are answering', async () => {
      seed({ limit: 20 });
      await students.start(sara, 'quiz');
      await take('right', bruno);
      for (const enrollment of store.rows().enrollments) enrollment.excluded = true;

      expect(await row()).toMatchObject({ enrolled: false, status: 'IN_PROGRESS' });
      await expect(give({ extraMinutes: 5, closesAt: null })).resolves.toBeDefined();
      await expect(give({ classGroupId: 'GB', studentId: 's-beto', number: 2 })).rejects.toMatchObject(
        refused(409, 'Este estudiante ya no está en el curso'),
      );
      expect(saved()).toHaveLength(1);
    });

    it('is not said of who is in it', async () => {
      seed();
      expect(await row()).toMatchObject({ enrolled: true });
    });
  });

  describe('the group’s new times and their own notification', () => {
    const schedule = (closesAt: string) =>
      teacher.schedule(ana, 'quiz', { classGroupIds: ['GA'], opensAt: '2027-01-10T08:00', closesAt });
    const types = () => told().map((n) => n.type);
    const closing = () => told()[0].params['closesAt'];

    it('tells who handed in and has an unused chance without a closing of its own', async () => {
      seed({ groups: ['GA'] });
      await take();
      await give({ number: 2, closesAt: null });

      await schedule('2027-01-10T11:00');

      expect(types()).toEqual(['QUIZ_NEW_CHANCE']);
      expect(closing()).toBe('2027-01-10T16:00:00.000Z');
    });

    it('replaces that of who has only extra minutes, in place of the group’s', async () => {
      seed({ limit: 20, groups: ['GA'] });
      await give({ closesAt: null, extraMinutes: 10 });
      store.rows().notifications[0].read = true;

      await schedule('2027-01-10T11:00');

      expect(types()).toEqual(['QUIZ_MORE_TIME']);
      expect(told()[0]).toMatchObject({ read: false, params: { minutes: 30, closesAt: '2027-01-10T16:00:00.000Z' } });
    });

    it('does so when the group’s closing moves past their own', async () => {
      seed({ groups: ['GA'] });
      await give({ closesAt: '2027-01-10T11:00' });
      await schedule('2027-01-10T12:00');
      expect(types()).toEqual(['QUIZ_MORE_TIME']);
      expect(closing()).toBe('2027-01-10T17:00:00.000Z');
    });

    it('sends nothing of another group’s times to who still has their own in the one they left', async () => {
      seed();
      await give();
      store.rows().students[0].classGroupId = 'GB';
      await teacher.schedule(ana, 'quiz', {
        classGroupIds: ['GB'],
        opensAt: '2027-01-10T08:00',
        closesAt: '2027-01-10T11:00',
      });
      expect(types()).toEqual(['QUIZ_MORE_TIME']);
    });
  });

  describe('publishing and the right answers (BR .13, .14)', () => {
    it('hides the right answers from everyone while a chance is open, and warns when they were out', async () => {
      seed();
      await take('right', bruno);
      closed();
      expect((await read(bruno)).result?.answers).toBe('SHOWN');
      expect((await results.results(ana, 'quiz')).rightAnswersOut).toBe(true);

      const page = await give();

      // Hidden again, but they were out.
      expect(page.rightAnswersOut).toBe(true);
      const theirs = await read(bruno);
      expect([theirs.result?.answers, theirs.review]).toEqual(['LATER', undefined]);
      expect(JSON.stringify(theirs)).not.toContain(TOMORROW_AT.toISOString());
      now = after(TOMORROW_AT, 10_000);
      expect((await read(bruno)).result?.answers).toBe('LATER');
      now = after(TOMORROW_AT, 10_001);
      expect((await read(bruno)).result?.answers).toBe('SHOWN');
    });

    it('doesn’t say they were out when a chance was already waiting as the groups closed', async () => {
      seed();
      await give();
      closed();
      expect((await results.results(ana, 'quiz')).rightAnswersOut).toBe(false);
      now = after(TOMORROW_AT, 60_000);
      expect((await results.results(ana, 'quiz')).rightAnswersOut).toBe(true);
    });

    it('doesn’t say written answers were out for a chance given before their first publication', async () => {
      seed({ written: true });
      await take('right', bruno, 'Porque sí');
      closed();
      // Closed for everyone, but nobody could read them yet.
      await give();
      const [answer] = (await grading.toGrade(ana, 'quiz', 'GB')).answers;
      await grading.grade(ana, answer.id, { points: 2, version: answer.version });
      expect((await results.publish(ana, 'quiz', 'GB')).rightAnswersOut).toBe(false);
      now = after(TOMORROW_AT, 60_000);
      expect((await results.results(ana, 'quiz')).rightAnswersOut).toBe(true);
    });

    it('says written answers were out for a chance given after their publication', async () => {
      seed({ written: true });
      await take('right', bruno, 'Porque sí');
      closed();
      const [answer] = (await grading.toGrade(ana, 'quiz', 'GB')).answers;
      await grading.grade(ana, answer.id, { points: 2, version: answer.version });
      await results.publish(ana, 'quiz', 'GB');
      now = after(now, 60_000);
      expect((await give()).rightAnswersOut).toBe(true);
    });

    it('never puts a reason, or another student’s times, in what a student reads', async () => {
      seed({ limit: 20 });
      await give({ reason: 'Estaba enferma' });
      await give({
        classGroupId: 'GB',
        studentId: 's-beto',
        closesAt: '2027-03-03T10:00',
        extraMinutes: 77,
        reason: 'Duelo familiar',
      });
      const everything = JSON.stringify([
        await students.findAll(sara),
        await students.findAll(sara, true),
        await read(),
        await students.start(sara, 'quiz'),
        await read(),
      ]);
      for (const hidden of [
        'enferma',
        'Duelo',
        'reason',
        'extension',
        'authorId',
        's-beto',
        '2027-03-03',
        '"timeLimitMinutes":97',
      ]) {
        expect([hidden, everything.includes(hidden)]).toEqual([hidden, false]);
      }
    });

    it('publishes without waiting for who has more time, and tells them when their score is ready', async () => {
      seed({ written: true });
      await give();
      const { attempt } = await students.start(sara, 'quiz');
      await students.saveAnswer(sara, attempt!.id, 'why', { text: 'porque sí' });
      closed();
      const page0 = await results.results(ana, 'quiz');
      expect(page0.totals.inProgress).toBe(1);
      expect(page0.publish).toMatchObject({ canPublish: true, reasons: [], answering: 0 });
      await results.publish(ana, 'quiz', 'GA');
      const resultsTold = () => told().filter((n) => n.type === 'QUIZ_RESULTS').length;
      expect(resultsTold()).toBe(0);

      await students.submit(sara, attempt!.id);
      expect(resultsTold()).toBe(0);
      expect((await read()).result).toMatchObject({ status: 'WAITING' });
      const page = await grading.toGrade(ana, 'quiz');
      // Nobody has seen this score yet: no reason (BR .12).
      expect(page.answers).toMatchObject([{ reasonRequired: false }]);
      const [{ id, version }] = page.answers;
      const graded = await grading.grade(ana, id, { points: 1, version });
      expect(resultsTold()).toBe(1);
      expect((await read()).result).toMatchObject({ status: 'SCORED', score: 1, answers: 'LATER' });
      await expect(grading.grade(ana, id, { points: 2, version: graded.version })).rejects.toMatchObject({
        status: 400,
        response: expect.objectContaining({ code: 'QUIZ_REASON_REQUIRED' }),
      });
    });

    it('tells a late score that needs no grading as soon as it is handed in', async () => {
      seed({ written: true });
      closed();
      await results.publish(ana, 'quiz', 'GA');
      await give();
      await take('right');
      expect(told().filter((n) => n.type === 'QUIZ_RESULTS')).toHaveLength(1);
      expect((await read()).result).toMatchObject({ status: 'SCORED', score: 2 });
    });

    it('still waits for the seconds of grace of the others', async () => {
      seed({ written: true });
      await students.start(bruno, 'quiz');
      expect((await results.results(ana, 'quiz', 'GB')).publish).toMatchObject({ answering: 1 });
      now = after(CLOSES, 5_000);
      await expect(results.publish(ana, 'quiz', 'GB')).rejects.toMatchObject({ status: 409 });
    });
  });

  describe('the group’s times', () => {
    it('keeps each one’s minutes and later closing when the group’s moves', async () => {
      seed({ limit: 60, groups: ['GA'] });
      await give({ extraMinutes: 30 });
      await students.start(sara, 'quiz');
      const schedule = (closesAt: string) =>
        teacher.schedule(ana, 'quiz', { classGroupIds: ['GA'], opensAt: '2027-01-10T08:00', closesAt });

      await schedule('2027-01-10T09:30');
      expect(attempts()[0].deadlineAt).toEqual(at('2027-01-10T15:30:00Z'));
      await schedule('2027-01-12T09:00');
      expect(attempts()[0].deadlineAt).toEqual(at('2027-01-10T15:30:00Z'));
    });

    it('tells nothing of the group’s new closing to who closes later than it', async () => {
      seed({ groups: ['GA'] });
      await give();
      const schedule = (closesAt: string) =>
        teacher.schedule(ana, 'quiz', { classGroupIds: ['GA'], opensAt: '2027-01-10T08:00', closesAt });
      const scheduled = () => told().filter((n) => n.type === 'QUIZ_SCHEDULED').length;
      await schedule('2027-01-10T11:00');
      expect(scheduled()).toBe(0);
      await schedule('2027-01-12T10:00');
      // Past their own: theirs is said again, with the new closing.
      expect(scheduled()).toBe(0);
      expect(told()).toMatchObject([{ type: 'QUIZ_MORE_TIME', params: { closesAt: '2027-01-12T15:00:00.000Z' } }]);
    });

    it('takes the extension and what was told with the schedule', async () => {
      seed();
      await give();
      await teacher.unschedule(ana, 'quiz', 'GA');
      expect([saved(), told()]).toEqual([[], []]);
    });
  });
});
