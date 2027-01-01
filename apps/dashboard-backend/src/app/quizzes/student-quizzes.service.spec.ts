jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { QuizDeadlinesService } from './quiz-deadlines.service';
import { admin, ana, guardian, quizStore, session, student } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';
import { StudentQuizzesService } from './student-quizzes.service';

/** School SCH1 is in Panama, UTC-5. */
const OPENS = new Date('2027-01-10T13:00:00Z');
const CLOSES = new Date('2027-01-10T15:00:00Z');
const at = (iso: string) => new Date(iso);
const after = (date: Date, ms: number) => new Date(date.getTime() + ms);

const sara = student;
const beto = session('u-student-b', 'STUDENT');
const exempt = session('u-exempt', 'STUDENT');
const notEnrolled = session('u-out', 'STUDENT');
const nora = session('u-student9', 'STUDENT', 'org-2');

const conflict = (message: string) => ({ status: 409, response: expect.objectContaining({ message }) });
const notFound = { status: 404, response: expect.objectContaining({ message: 'Quiz no encontrado' }) };
const invalid = (message: string) => ({ status: 400, response: expect.objectContaining({ message }) });

describe('StudentQuizzesService (ACA-004-S04)', () => {
  let store: ReturnType<typeof quizStore>;
  let service: StudentQuizzesService;
  let teacher: QuizzesService;
  let job: QuizDeadlinesService;
  let now: Date;
  const clock = { now: () => now };

  /** A quiz of C1 with one question of each type, scheduled for 7° A. */
  const seed = (id = 'quiz', change: object = {}, times: { opensAt?: Date; closesAt?: Date; group?: string } = {}) => {
    store.seed({ id, title: id, details: '<p>Lee bien</p>', ...change });
    const question = (key: string, type: string, position: number, options: string[]) =>
      store.seedQuestion(
        { id: `${id}-${key}`, quizId: id, type, question: `<p>${key}</p>`, points: 2, position },
        options.map((option, i) => ({ id: `${id}-${key}-${i}`, option, isCorrect: i === 0, position: i })),
      );
    question('one', 'SINGLE_CHOICE', 0, ['a', 'b']);
    question('many', 'MULTIPLE_CHOICE', 1, ['a', 'b', 'c']);
    question('tf', 'TRUE_FALSE', 2, ['TRUE', 'FALSE']);
    question('text', 'TEXT', 3, []);
    store.seedSchedule({
      quizId: id,
      classGroupId: times.group ?? 'GA',
      opensAt: times.opensAt ?? OPENS,
      closesAt: times.closesAt ?? CLOSES,
    });
  };

  beforeEach(() => {
    store = quizStore();
    now = at('2027-01-10T14:00:00Z');
    service = new StudentQuizzesService(store.prisma, clock);
    teacher = new QuizzesService(store.prisma, clock);
    job = new QuizDeadlinesService(store.prisma, clock);
  });

  const ids = async (user = sara) => (await service.findAll(user)).data.map((q) => q.id);
  const attempt = () => store.rows().attempts[0];
  const start = async (change: object = {}) => {
    seed('quiz', change);
    return service.start(sara, 'quiz');
  };
  const save = (question: string, input: object, user = sara) =>
    service.saveAnswer(user, attempt().id, `quiz-${question}`, input);

  describe('which quizzes are a student’s (BR .19)', () => {
    beforeEach(() => seed());

    it('is scheduled for their group, in a course they are enrolled in', async () => {
      expect(await ids()).toEqual(['quiz']);
      for (const user of [beto, exempt, notEnrolled, nora]) {
        expect(await ids(user)).toEqual([]);
        await expect(service.findOne(user, 'quiz')).rejects.toMatchObject(notFound);
        await expect(service.start(user, 'quiz')).rejects.toMatchObject(notFound);
      }
      await expect(service.findOne(sara, 'none')).rejects.toMatchObject(notFound);
      await expect(service.start(sara, 'none')).rejects.toMatchObject(notFound);
      expect(store.rows().attempts).toEqual([]);
    });

    it('is nobody’s without a group, and no other organization’s', async () => {
      store.rows().students[0].classGroupId = null;
      expect(await ids()).toEqual([]);
      await expect(service.start(sara, 'quiz')).rejects.toMatchObject(notFound);
      store.rows().students[0].classGroupId = 'GA';
      store.rows().quizzes[0].organizationId = 'org-2';
      expect(await ids()).toEqual([]);
      await expect(service.findOne(sara, 'quiz')).rejects.toMatchObject(notFound);
    });

    it('stays theirs once started, after changing group and leaving the course', async () => {
      await service.start(sara, 'quiz');
      store.rows().students[0].classGroupId = 'GB';
      store.rows().enrollments[0].excluded = true;

      expect(await ids()).toEqual(['quiz']);
      expect(await service.start(sara, 'quiz')).toMatchObject({ status: 'IN_PROGRESS', closesAt: CLOSES });
      expect(await save('text', { text: 'sigo' })).toMatchObject({ answeredCount: 1 });
      expect(await service.submit(sara, attempt().id)).toMatchObject({ status: 'HANDED_IN' });
    });

    it('is refused to whoever has no student record', async () => {
      for (const user of [ana, admin, guardian]) {
        const calls = [
          service.findAll(user),
          service.findOne(user, 'quiz'),
          service.start(user, 'quiz'),
          service.saveAnswer(user, 'x', 'y', {}),
          service.submit(user, 'x'),
        ];
        for (const call of calls) await expect(call).rejects.toMatchObject({ status: 403 });
      }
    });

    it('hides another student’s attempt', async () => {
      await service.start(sara, 'quiz');
      await expect(save('text', { text: 'x' }, beto)).rejects.toMatchObject(notFound);
      await expect(service.submit(beto, attempt().id)).rejects.toMatchObject(notFound);
      await expect(service.submit(sara, 'none')).rejects.toMatchObject(notFound);
      expect(attempt().submittedAt).toBeNull();
    });
  });

  describe('the list and its statuses (FR-ACA-004.8)', () => {
    const status = async () => (await service.findAll(sara)).data[0].status;

    it('goes from upcoming to open at the opening, and to missed at the closing', async () => {
      seed();
      now = after(OPENS, -1);
      expect(await status()).toBe('UPCOMING');
      now = OPENS;
      expect(await status()).toBe('OPEN');
      now = after(CLOSES, -1);
      expect(await status()).toBe('OPEN');
      now = CLOSES;
      expect(await status()).toBe('MISSED');
    });

    it('is in progress through the deadline and its grace, and handed in after', async () => {
      await start({ timeLimitMinutes: 30 });
      const deadline = after(now, 30 * 60_000);
      for (const moment of [deadline, after(deadline, 10_000)]) {
        now = moment;
        expect(await status()).toBe('IN_PROGRESS');
      }
      now = after(deadline, 10_001);
      const [item] = (await service.findAll(sara)).data;
      expect(item).toMatchObject({ status: 'HANDED_IN', attempt: { submittedAt: deadline, autoSubmitted: true } });
      expect(attempt()).toMatchObject({ submittedAt: deadline, autoSubmitted: true });
    });

    it('orders open by closing, then upcoming by opening, then past newest first, with the time and zone', async () => {
      const hour = (n: number) => after(now, n * 3_600_000);
      seed('later', {}, { opensAt: hour(2), closesAt: hour(3) });
      seed('soon', {}, { opensAt: hour(1), closesAt: hour(9) });
      seed('open-long', {}, { opensAt: hour(-1), closesAt: hour(5) });
      seed('open-short', {}, { opensAt: hour(-1), closesAt: hour(1) });
      seed('old', {}, { opensAt: hour(-9), closesAt: hour(-8) });
      seed('recent', {}, { opensAt: hour(-3), closesAt: hour(-2) });

      const list = await service.findAll(sara);
      expect(list.data.map((q) => q.id)).toEqual(['open-short', 'open-long', 'soon', 'later', 'recent', 'old']);
      expect(list).toMatchObject({ now, timezone: 'America/Panama' });
      expect(list.data[0]).toEqual({
        id: 'open-short',
        title: 'open-short',
        course: { id: 'C1', name: 'Matemáticas 7' },
        opensAt: hour(-1),
        closesAt: hour(1),
        questionCount: 4,
        totalPoints: 8,
        timeLimitMinutes: null,
        status: 'OPEN',
        extended: false,
        newChance: false,
      });
    });

    it('keeps the last 100 past ones', async () => {
      for (let n = 1; n <= 101; n++) seed(`q${n}`, {}, { opensAt: at('2026-01-01T00:00:00Z'), closesAt: after(at('2026-01-02T00:00:00Z'), n) });
      const list = await ids();
      expect(list).toHaveLength(100);
      expect([list[0], list[99]]).toEqual(['q101', 'q2']);
    });
  });

  describe('what the home shows, `soon` (FR-HOM-001.15) @FR-ACA-004.20', () => {
    const soon = async (user = sara) => (await service.findAll(user, true)).data.map((q) => [q.id, q.status]);
    const week = 7 * 24 * 60 * 60_000;

    it('is what is open or started, and what opens within 7 days to the minute', async () => {
      seed('open');
      seed('in7', {}, { opensAt: after(now, week), closesAt: after(now, week + 3_600_000) });
      seed('later', {}, { opensAt: after(now, week + 60_000), closesAt: after(now, week + 3_600_000) });
      seed('missed', {}, { opensAt: at('2027-01-09T13:00:00Z'), closesAt: at('2027-01-09T15:00:00Z') });
      seed('done');
      seed('going');
      await service.start(sara, 'going');
      await service.start(sara, 'done');
      await service.submit(sara, store.rows().attempts.find((a) => a.quizId === 'done')!.id);

      expect(await soon()).toEqual([
        ['going', 'IN_PROGRESS'],
        ['open', 'OPEN'],
        ['in7', 'UPCOMING'],
      ]);
      expect(await ids()).toEqual(expect.arrayContaining(['later', 'missed', 'done']));
    });

    it('is only the caller’s', async () => {
      seed();
      seed('other', {}, { group: 'GB' });

      expect(await soon()).toEqual([['quiz', 'OPEN']]);
      for (const user of [exempt, notEnrolled, nora]) expect(await soon(user)).toEqual([]);
    });
  });

  describe('before, during and after (FR-ACA-004.9, BR .11)', () => {
    it('sends only the header before the opening, and the instructions once open', async () => {
      seed();
      now = after(OPENS, -1);
      const upcoming = await service.findOne(sara, 'quiz');
      expect(Object.keys(upcoming).sort()).toEqual(
        [
          'closesAt',
          'course',
          'extended',
          'id',
          'newChance',
          'now',
          'opensAt',
          'questionCount',
          'status',
          'timeLimitMinutes',
          'timezone',
          'title',
          'totalPoints',
        ],
      );
      now = OPENS;
      const open = await service.findOne(sara, 'quiz');
      expect(open).toMatchObject({ status: 'OPEN', details: '<p>Lee bien</p>' });
      for (const key of ['questions', 'answers', 'oneAtATime', 'attempt']) expect(open).not.toHaveProperty(key);
    });

    it('sends the questions in order while answering, and none after handing in', async () => {
      const started = await start({ oneAtATime: true });
      expect(started).toMatchObject({
        status: 'IN_PROGRESS',
        oneAtATime: true,
        answers: [],
        attempt: { startedAt: now, deadlineAt: CLOSES, submittedAt: null, answeredCount: 0 },
      });
      expect(started.questions?.map((q) => [q.id, q.type, q.text, q.points, q.options.map((o) => o.text)])).toEqual([
        ['quiz-one', 'SINGLE_CHOICE', '<p>one</p>', 2, ['a', 'b']],
        ['quiz-many', 'MULTIPLE_CHOICE', '<p>many</p>', 2, ['a', 'b', 'c']],
        ['quiz-tf', 'TRUE_FALSE', '<p>tf</p>', 2, ['TRUE', 'FALSE']],
        ['quiz-text', 'TEXT', '<p>text</p>', 2, []],
      ]);
      await save('text', { text: 'porque sí' });
      await save('many', { optionIds: ['quiz-many-2', 'quiz-many-0'] });
      expect((await service.findOne(sara, 'quiz')).answers).toEqual([
        { questionId: 'quiz-many', optionIds: ['quiz-many-0', 'quiz-many-2'], text: null },
        { questionId: 'quiz-text', optionIds: [], text: 'porque sí' },
      ]);

      const done = await service.submit(sara, attempt().id);
      expect(done).toMatchObject({
        status: 'HANDED_IN',
        attempt: { submittedAt: now, autoSubmitted: false, answeredCount: 2 },
      });
      for (const key of ['questions', 'answers', 'oneAtATime']) expect(done).not.toHaveProperty(key);
    });

    it('never carries or asks for the correct options', async () => {
      seed();
      const responses: unknown[] = [await service.findAll(sara), await service.findOne(sara, 'quiz')];
      responses.push(await service.start(sara, 'quiz'));
      responses.push(await save('one', { optionIds: ['quiz-one-0'] }));
      responses.push(await service.findOne(sara, 'quiz'), await service.submit(sara, attempt().id));
      expect(JSON.stringify(responses)).not.toMatch(/isCorrect|correct|earned|comment/i);
      expect(store.selects.length).toBeGreaterThan(5);
      expect(JSON.stringify(store.selects)).not.toMatch(/isCorrect|comment/);
    });
  });

  describe('starting (BR .7, .8, .9)', () => {
    it('ends at the limit or the closing, whichever comes first', async () => {
      expect((await start({ timeLimitMinutes: 30 })).attempt?.deadlineAt).toEqual(after(now, 30 * 60_000));
      seed('long', { timeLimitMinutes: 90 });
      expect((await service.start(sara, 'long')).attempt?.deadlineAt).toEqual(CLOSES);
    });

    it('gives the same attempt the second time', async () => {
      const first = await start();
      now = after(now, 60_000);
      const again = await service.start(sara, 'quiz');
      expect(again.attempt).toEqual(first.attempt);
      expect(store.rows().attempts).toHaveLength(1);
    });

    it('reads the attempt another call made at the same time', async () => {
      seed();
      const find = store.prisma.quizAttempt.findFirst;
      // This call looked before the other had written.
      store.prisma.quizAttempt.findFirst = async (query: object) => {
        store.prisma.quizAttempt.findFirst = find;
        store.seedAttempt({ quizId: 'quiz' });
        return null;
      };
      // The fake's rollback would take the other call's row away too.
      store.prisma.$transaction = async (work: (tx: unknown) => unknown) => work(store.prisma);
      expect((await service.start(sara, 'quiz')).status).toBe('IN_PROGRESS');
      expect(store.rows().attempts).toHaveLength(1);
    });

    it('is refused before the opening and from the closing on', async () => {
      seed();
      now = after(OPENS, -1);
      await expect(service.start(sara, 'quiz')).rejects.toMatchObject(conflict('Este quiz todavía no abre'));
      now = CLOSES;
      await expect(service.start(sara, 'quiz')).rejects.toMatchObject(conflict('Este quiz ya cerró'));
      expect(store.rows().attempts).toEqual([]);
      now = OPENS;
      await expect(service.start(sara, 'quiz')).resolves.toMatchObject({ status: 'IN_PROGRESS' });
    });

    it('is refused once handed in, by the student or by the clock', async () => {
      await start({ timeLimitMinutes: 10 });
      await service.submit(sara, attempt().id);
      await expect(service.start(sara, 'quiz')).rejects.toMatchObject(conflict('Ya entregaste este quiz'));

      seed('other', { timeLimitMinutes: 10 });
      await service.start(sara, 'other');
      now = after(now, 11 * 60_000);
      await expect(service.start(sara, 'other')).rejects.toMatchObject(conflict('Ya entregaste este quiz'));
      expect(store.rows().attempts[1]).toMatchObject({ autoSubmitted: true });
    });
  });

  describe('saving answers (FR-ACA-004.10)', () => {
    beforeEach(() => start());

    it('replaces the answer, and an empty one clears it', async () => {
      expect(await save('one', { optionIds: ['quiz-one-1'] })).toEqual({
        now,
        savedAt: now,
        deadlineAt: CLOSES,
        answeredCount: 1,
      });
      await save('one', { optionIds: ['quiz-one-0'] });
      await save('text', { text: '  uno\ndos ' });
      expect(store.rows().answers.map((a) => [a.questionId, a.optionIds, a.text])).toEqual([
        ['quiz-one', ['quiz-one-0'], null],
        ['quiz-text', [], '  uno\ndos '],
      ]);
      expect((await save('one', { optionIds: [] })).answeredCount).toBe(1);
      expect((await save('text', { text: ' \n ' })).answeredCount).toBe(0);
      expect((await save('many', {})).answeredCount).toBe(0);
    });

    it.each([
      ['one', { optionIds: ['quiz-one-0', 'quiz-one-1'] }, 'Esta pregunta admite una sola opción'],
      ['tf', { optionIds: ['quiz-tf-0', 'quiz-tf-1'] }, 'Esta pregunta admite una sola opción'],
      ['many', { optionIds: ['quiz-many-0', 'quiz-many-0'] }, 'Una opción está repetida o no es de esta pregunta'],
      ['one', { optionIds: ['quiz-many-0'] }, 'Una opción está repetida o no es de esta pregunta'],
      ['text', { optionIds: ['quiz-one-0'] }, 'Una opción está repetida o no es de esta pregunta'],
      ['one', { text: 'a' }, 'Solo una respuesta escrita lleva texto'],
      ['none', { text: 'a' }, 'Esta pregunta no es de este quiz'],
    ])('refuses %s with %j', async (question, input, message) => {
      await expect(save(question, input)).rejects.toMatchObject(invalid(message));
      expect(store.rows().answers).toEqual([]);
    });

    it('refuses a question of another quiz', async () => {
      seed('other');
      await expect(service.saveAnswer(sara, attempt().id, 'other-text', { text: 'a' })).rejects.toMatchObject(
        invalid('Esta pregunta no es de este quiz'),
      );
    });

    it('is refused once handed in', async () => {
      await service.submit(sara, attempt().id);
      await expect(save('text', { text: 'tarde' })).rejects.toMatchObject(conflict('Ya entregaste este quiz'));
      expect(store.rows().answers).toEqual([]);
    });

    it('is kept up to 10 seconds after the deadline, and refused later', async () => {
      now = after(CLOSES, 10_000);
      await expect(save('text', { text: 'a tiempo' })).resolves.toMatchObject({ answeredCount: 1 });
      now = after(CLOSES, 10_001);
      await expect(save('text', { text: 'tarde' })).rejects.toMatchObject(conflict('Se acabó el tiempo'));
      expect(attempt()).toMatchObject({ submittedAt: CLOSES, autoSubmitted: true });
      // The same once it is handed in.
      await expect(save('text', { text: 'tarde' })).rejects.toMatchObject(conflict('Se acabó el tiempo'));
      expect(store.rows().answers[0].text).toBe('a tiempo');
    });
  });

  describe('handing in and running out of time (FR-ACA-004.12)', () => {
    beforeEach(() => start({ timeLimitMinutes: 30 }));
    const deadline = () => attempt().deadlineAt;

    it('gives the same result the second time', async () => {
      const first = await service.submit(sara, attempt().id);
      now = after(now, 60_000);
      const again = await service.submit(sara, attempt().id);
      expect(again.attempt).toEqual(first.attempt);
      expect(again.attempt?.submittedAt).not.toEqual(now);
    });

    it('counts as handed in at the deadline, by itself, when it comes after it', async () => {
      now = after(deadline(), 5_000);
      expect((await service.submit(sara, attempt().id)).attempt).toMatchObject({
        submittedAt: deadline(),
        autoSubmitted: true,
      });
    });

    it('is handed in by the job once the grace is over, and only then', async () => {
      now = after(deadline(), 10_000);
      expect(await job.handInOutOfTime()).toBe(0);
      now = after(deadline(), 10_001);
      expect(await job.handInOutOfTime()).toBe(1);
      expect(await job.handInOutOfTime()).toBe(0);
      expect(attempt()).toMatchObject({ submittedAt: deadline(), autoSubmitted: true });
    });

    it('is handed in by a read that finds it out of time', async () => {
      now = after(deadline(), 60_000);
      const read = await service.findOne(sara, 'quiz');
      expect(read).toMatchObject({ status: 'HANDED_IN', attempt: { autoSubmitted: true } });
      expect(read).not.toHaveProperty('questions');
    });
  });

  describe('what the teacher can still change (BR .5, .6)', () => {
    const closing = (closesAt: string, classGroupIds = ['GA']) =>
      // In the school's clock.
      teacher.schedule(ana, 'quiz', { classGroupIds, opensAt: '2027-01-10T08:00', closesAt });

    it('moves the deadline of the attempts in progress with the closing, within the limit', async () => {
      await start({ timeLimitMinutes: 45 });
      const limit = after(now, 45 * 60_000);
      await closing('2027-01-10T09:30');
      expect(attempt().deadlineAt).toEqual(at('2027-01-10T14:30:00Z'));
      await closing('2027-01-10T12:00');
      expect(attempt().deadlineAt).toEqual(limit);
    });

    it('moves it with no limit too, and leaves what was handed in or out of time', async () => {
      await start();
      store.seedAttempt({ quizId: 'quiz', studentId: 's-exempt', submittedAt: now, deadlineAt: CLOSES });
      store.seedAttempt({ quizId: 'quiz', studentId: 's-out', deadlineAt: after(now, -60_000) });
      await closing('2027-01-10T12:00');
      const later = at('2027-01-10T17:00:00Z');
      expect(store.rows().attempts.map((a) => [a.deadlineAt, a.submittedAt])).toEqual([
        [later, null],
        [CLOSES, now],
        [after(now, -60_000), after(now, -60_000)],
      ]);
    });

    it('leaves the attempts of another group', async () => {
      await start();
      store.seedSchedule({ quizId: 'quiz', classGroupId: 'GB', opensAt: OPENS, closesAt: CLOSES });
      store.seedAttempt({ quizId: 'quiz', group: 'GB', studentId: 's-beto', deadlineAt: CLOSES });
      await closing('2027-01-10T12:00', ['GB']);
      expect(store.rows().attempts.map((a) => a.deadlineAt)).toEqual([CLOSES, at('2027-01-10T17:00:00Z')]);
    });

    it('locks how the questions are shown once someone started', async () => {
      seed();
      expect((await teacher.update(ana, 'quiz', { oneAtATime: true })).oneAtATime).toBe(true);
      await service.start(sara, 'quiz');
      await expect(teacher.update(ana, 'quiz', { oneAtATime: false })).rejects.toMatchObject(
        conflict('Un estudiante ya comenzó este quiz; ya no puedes cambiar cómo se muestran las preguntas'),
      );
      expect(await teacher.update(ana, 'quiz', { oneAtATime: true, title: 'x' })).toMatchObject({
        title: 'x',
        oneAtATime: true,
        started: true,
      });
      await expect(teacher.remove(ana, 'quiz')).rejects.toMatchObject({ status: 409 });
      await expect(teacher.unschedule(ana, 'quiz', 'GA')).rejects.toMatchObject({ status: 409 });
    });

    it('creates with all the questions on one page unless told, and a copy keeps the choice', async () => {
      const make = (change: object) => teacher.create(ana, { title: 'T', courseId: 'C1', ...change });
      expect((await make({})).oneAtATime).toBe(false);
      const chosen = await make({ oneAtATime: true });
      expect(chosen.oneAtATime).toBe(true);
      expect((await teacher.copy(ana, chosen.id, { title: 'C', courseId: 'C1' })).oneAtATime).toBe(true);
    });
  });
});
