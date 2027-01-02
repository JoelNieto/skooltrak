jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UpdateQuizInput } from './dto/quiz.input';
import { QuizDetail } from './entities/quiz.entity';
import { admin, ana, beto, copy, guardian, otherAdmin, quizStore, session, student } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';

const option = (text: string, isCorrect = false) => ({ option: text, isCorrect });
const single = {
  type: 'SINGLE_CHOICE' as const,
  question: '<p>¿1 + 1?</p>',
  points: 2,
  options: [option('1'), option('2', true), option('3')],
};
const written = { type: 'TEXT' as const, question: '<p>Explica.</p>', points: 1.5 };
const trueFalse = {
  type: 'TRUE_FALSE' as const,
  question: '<p>El sol es una estrella.</p>',
  points: 0.5,
  options: [option('Verdadero', true), option('Falso')],
};

/** The questions of an answer, as the editor sends them back. */
const sent = (quiz: QuizDetail): NonNullable<UpdateQuizInput['questions']> => copy(quiz.questions);

const notFound = (message: string) => ({ status: 404, response: expect.objectContaining({ message }) });

describe('QuizzesService', () => {
  let store: ReturnType<typeof quizStore>;
  let service: QuizzesService;

  beforeEach(() => {
    store = quizStore();
    service = new QuizzesService(store.prisma);
  });

  const create = (questions: object[] = [single, written, trueFalse], user = ana, courseId = 'C1') =>
    service.create(user, { title: 'Fracciones', courseId, questions } as never);

  describe('writing a draft (FR-ACA-004.2, .3)', () => {
    it('saves the questions and options in order, with the course’s teacher and organization', async () => {
      const quiz = await service.create(admin, {
        title: 'Fracciones',
        courseId: 'C1',
        details: '<p onclick="x()">Lee <script>x</script>bien</p>',
        questions: [single, written, trueFalse],
        teacherId: 't-beto',
        organizationId: 'org-2',
      } as never);

      expect(store.rows().quizzes).toEqual([
        expect.objectContaining({ teacherId: 't-ana', organizationId: 'org-1', courseId: 'C1' }),
      ]);
      expect(quiz).toMatchObject({
        title: 'Fracciones',
        details: '<p>Lee bien</p>',
        course: { id: 'C1', name: 'Matemáticas 7' },
        state: 'DRAFT',
      });
      expect(quiz.course).toEqual({ id: 'C1', name: 'Matemáticas 7' });
      expect(quiz.questions.map((q) => [q.type, q.points])).toEqual([
        ['SINGLE_CHOICE', 2],
        ['TEXT', 1.5],
        ['TRUE_FALSE', 0.5],
      ]);
      expect(quiz.questions[0].options.map((o) => [o.option, o.isCorrect])).toEqual([
        ['1', false],
        ['2', true],
        ['3', false],
      ]);
      expect(quiz.questions[1].options).toEqual([]);
      expect(quiz.questions[2].options.map((o) => [o.option, o.isCorrect])).toEqual([
        ['TRUE', true],
        ['FALSE', false],
      ]);
      expect(store.rows().questions.map((q) => q.position)).toEqual([0, 1, 2]);
    });

    it('saves an incomplete draft: no text, points, options or correct one', async () => {
      const quiz = await create([
        { type: 'MULTIPLE_CHOICE', question: '<p></p>', points: null },
        { type: 'SINGLE_CHOICE', question: '', options: [option('')] },
        { type: 'TRUE_FALSE', question: '' },
        { type: 'TEXT', question: '', options: [option('ignored', true)] },
      ]);

      expect(quiz.questions.map((q) => [q.question, q.points, q.options.map((o) => o.option)])).toEqual([
        ['', null, []],
        ['', null, ['']],
        ['', null, ['TRUE', 'FALSE']],
        ['', null, []],
      ]);
      expect(await service.create(ana, { title: 'Vacío', courseId: 'C1' })).toMatchObject({ details: '', questions: [] });
    });

    it('keeps options as typed, not as HTML', async () => {
      const quiz = await create([{ ...single, options: [option('x < 5 & <b>')] }]);
      expect(quiz.questions[0].options[0].option).toBe('x < 5 & <b>');
    });

    it('has no teacher when the course has none', async () => {
      await create([], admin, 'C3');
      expect(store.rows().quizzes[0].teacherId).toBeNull();
    });

    it.each([
      ['another teacher’s course', ana, 'C2'],
      ['another organization’s course', ana, 'C9'],
      ['a course that doesn’t exist', ana, 'C-none'],
      ['an administrator of another organization', otherAdmin, 'C1'],
      ['a student', student, 'C1'],
      ['a guardian', guardian, 'C1'],
      ['a teacher with no record', session('u-new', 'TEACHER'), 'C1'],
    ])('refuses %s with the same answer', async (_name, user, courseId) => {
      await expect(create([single], user, courseId)).rejects.toMatchObject(notFound('Curso no encontrado'));
      expect(store.writes).toEqual([]);
    });

    it('refuses a new quiz that names ids', async () => {
      await expect(create([{ ...single, id: 'q-other' }])).rejects.toThrow(BadRequestException);
      await expect(create([{ ...single, options: [{ ...option('a'), id: 'o-other' }] }])).rejects.toThrow(
        BadRequestException,
      );
      expect(store.writes).toEqual([]);
    });
  });

  describe('saving again', () => {
    let quiz: QuizDetail;
    beforeEach(async () => {
      quiz = await create();
      store.writes.length = 0;
    });
    const save = (input: UpdateQuizInput, user = ana) => service.update(user, quiz.id, input);
    const ids = (q: QuizDetail) => q.questions.map((each) => [each.id, each.options.map((o) => o.id)]);

    it('keeps every id when nothing changes, and writes no question', async () => {
      const again = await save({ questions: sent(quiz) });
      expect(ids(again)).toEqual(ids(quiz));
      expect(store.writes).toEqual(['quiz.update']);
    });

    it('keeps ids when the correct option moves and the order changes', async () => {
      const questions = sent(quiz);
      questions[0].options = [questions[0].options![2], questions[0].options![0], questions[0].options![1]];
      questions[0].options[0].isCorrect = true;
      questions[0].options[2].isCorrect = false;
      questions.reverse();

      const saved = await save({ questions });
      expect(saved.questions.map((q) => q.id)).toEqual([...quiz.questions].reverse().map((q) => q.id));
      expect(saved.questions[2].options.map((o) => [o.id, o.option, o.isCorrect])).toEqual(
        [2, 0, 1].map((i, at) => [quiz.questions[0].options[i].id, ['3', '1', '2'][at], at === 0]),
      );
      expect(store.writes).not.toContain('quizQuestion.create');
    });

    it('creates what is new and deletes what is missing', async () => {
      const [first, , third] = sent(quiz);
      first.options = [first.options![1], option('4')];
      const saved = await save({ questions: [{ ...written, question: '<p>Otra</p>' }, first, third] });

      expect(saved.questions.map((q) => q.question)).toEqual(['<p>Otra</p>', single.question, trueFalse.question]);
      expect(quiz.questions.map((q) => q.id)).not.toContain(saved.questions[0].id);
      expect(saved.questions[1].options.map((o) => o.option)).toEqual(['2', '4']);
      expect(saved.questions[1].options[0].id).toBe(quiz.questions[0].options[1].id);
      expect(store.rows().questions).toHaveLength(3);
      expect(store.rows().options).toHaveLength(4);
    });

    it('changes the type, dropping the options of a written answer', async () => {
      const questions = sent(quiz);
      questions[0] = { ...questions[0], type: 'TEXT' };
      questions[2] = { ...questions[2], type: 'SINGLE_CHOICE', options: questions[2].options };
      const saved = await save({ questions });
      expect(saved.questions[0].options).toEqual([]);
      expect(saved.questions[2].options.map((o) => o.option)).toEqual(['TRUE', 'FALSE']);
    });

    it('leaves the questions when none are sent', async () => {
      const saved = await save({ title: 'Nuevo' });
      expect(saved.title).toBe('Nuevo');
      expect(saved.details).toBe(quiz.details);
      expect(ids(saved)).toEqual(ids(quiz));
      expect(store.writes).toEqual(['quiz.update']);
    });

    it('takes the teacher of the course it moves to, and refuses a course that isn’t the caller’s', async () => {
      await service.update(admin, quiz.id, { courseId: 'C2' });
      expect(store.rows().quizzes[0]).toMatchObject({ courseId: 'C2', teacherId: 't-beto' });
      await service.update(admin, quiz.id, { courseId: 'C3' });
      expect(store.rows().quizzes[0].teacherId).toBeNull();

      store.rows().courses[2].teacherId = 't-ana';
      for (const courseId of ['C2', 'C9', 'C-none']) {
        await expect(save({ courseId, title: 'x' })).rejects.toMatchObject(notFound('Curso no encontrado'));
      }
      expect(store.rows().quizzes[0]).toMatchObject({ courseId: 'C3', title: 'Fracciones' });
    });

    it('refuses ids that aren’t this quiz’s, or come twice', async () => {
      const other = await create([single]);
      store.writes.length = 0;
      const wrong: ((q: NonNullable<UpdateQuizInput['questions']>) => void)[] = [
        (q) => (q[0].id = other.questions[0].id),
        (q) => (q[0].id = 'q-none'),
        (q) => q.push(q[0]),
        (q) => (q[0].options![0].id = other.questions[0].options[0].id),
        (q) => (q[0].options![0].id = q[2].options![0].id),
        (q) => (q[0].options![0].id = q[0].options![1].id),
      ];
      for (const change of wrong) {
        const questions = sent(quiz);
        change(questions);
        await expect(save({ questions })).rejects.toThrow('Una pregunta u opción está repetida o no es de este quiz');
      }
      await expect(save({ questions: [{ ...trueFalse, options: [...trueFalse.options, option('?')] }] })).rejects.toThrow(
        BadRequestException,
      );
      expect(store.writes).toEqual([]);
    });

    it('saves all or nothing', async () => {
      const before = copy(store.rows());
      store.failure.on = 'quizQuestion.create';
      const [first] = sent(quiz);
      await expect(save({ title: 'x', questions: [{ ...first, points: 5 }, written] })).rejects.toThrow('fail');
      // The deletes and the update had run.
      expect(store.writes).toEqual(expect.arrayContaining(['quizQuestion.deleteMany', 'quizQuestion.update']));
      expect(store.rows()).toEqual(before);
    });

    it('doesn’t change the questions, nor delete, once it has answers (BR .5, .6)', async () => {
      store.seedAttempt({ quizId: quiz.id });
      const questions = sent(quiz);
      questions[0].points = 9;
      await expect(save({ questions })).rejects.toThrow(
        new ConflictException('Un estudiante ya comenzó este quiz; ya no puedes cambiar las preguntas'),
      );
      await expect(save({ questions: [] })).rejects.toThrow(ConflictException);
      await expect(service.remove(ana, quiz.id)).rejects.toThrow(
        new ConflictException('Este quiz ya tiene respuestas; no se puede eliminar'),
      );
      expect(store.writes).toEqual([]);

      // The rest can, also with the same questions sent along.
      const saved = await save({ title: 'Nuevo', details: '<p>a</p>', questions: sent(quiz) });
      expect(saved).toMatchObject({ title: 'Nuevo', details: '<p>a</p>' });
    });
  });

  describe('copying (FR-ACA-004.5)', () => {
    let source: QuizDetail;
    beforeEach(async () => {
      source = await service.create(ana, {
        title: 'Fracciones',
        courseId: 'C1',
        details: '<p>Lee bien</p>',
        questions: [single, written, trueFalse],
      } as never);
      store.rows().courses[1].teacherId = 't-ana';
      store.writes.length = 0;
    });
    const content = (quiz: QuizDetail) =>
      quiz.questions.map(({ type, question, points, options }) => ({
        type,
        question,
        points,
        options: options.map(({ option, isCorrect }) => [option, isCorrect]),
      }));
    const everyId = (quiz: QuizDetail) => [quiz.id, ...quiz.questions.flatMap((q) => [q.id, ...q.options.map((o) => o.id)])];

    it('copies details, questions and options in order, with new ids and the correct ones kept', async () => {
      const before = copy(store.rows());
      const made = await service.copy(ana, source.id, { title: 'Copia', courseId: 'C2' });

      expect(made).toMatchObject({
        title: 'Copia',
        details: '<p>Lee bien</p>',
        course: { id: 'C2', name: 'Ciencias 8' },
        state: 'DRAFT',
      });
      expect(content(made)).toEqual(content(source));
      expect(everyId(made).filter((id) => everyId(source).includes(id))).toEqual([]);
      expect(store.writes).toEqual(['quiz.create']);
      // The original is as it was.
      expect(store.rows().quizzes[0]).toEqual(before.quizzes[0]);
      expect(store.rows().questions.slice(0, 3)).toEqual(before.questions);
      expect(store.rows().options.slice(0, before.options.length)).toEqual(before.options);
    });

    it('takes the teacher and organization of the target course, and no submissions', async () => {
      for (const studentId of ['s-sara', 's-beto']) store.seedAttempt({ quizId: source.id, studentId });
      const made = await service.copy(admin, source.id, { title: 'Copia', courseId: 'C3' });
      expect(store.rows().quizzes.find((q) => q.id === made.id)).toMatchObject({
        courseId: 'C3',
        organizationId: 'org-1',
        teacherId: null,
      });
    });

    it('copies an incomplete draft', async () => {
      store.seed({ id: 'empty' });
      store.seedQuestion({ id: 'bare', quizId: 'empty', type: 'SINGLE_CHOICE', question: '', points: null, position: 0 });
      const made = await service.copy(ana, 'empty', { title: 'Copia', courseId: 'C1' });
      expect(content(made)).toEqual([{ type: 'SINGLE_CHOICE', question: '', points: null, options: [] }]);
    });

    it.each([
      ['a teacher of another course', beto],
      ['an administrator of another organization', otherAdmin],
      ['a student', student],
      ['a guardian', guardian],
    ])('refuses the source to %s', async (_name, user) => {
      store.rows().courses[1].teacherId = 't-beto';
      await expect(service.copy(user, source.id, { title: 'x', courseId: 'C2' })).rejects.toMatchObject(
        notFound('Quiz no encontrado'),
      );
      expect(store.writes).toEqual([]);
    });

    it.each(['C3', 'C9', 'C-none'])('refuses %s, a course that isn’t the caller’s, as the target', async (courseId) => {
      await expect(service.copy(ana, source.id, { title: 'x', courseId })).rejects.toMatchObject(
        notFound('Curso no encontrado'),
      );
      expect(store.writes).toEqual([]);
      expect(store.rows().quizzes).toHaveLength(1);
    });
  });

  describe('access (BR .19)', () => {
    beforeEach(() => {
      store.seed({ id: 'mine' });
      store.seed({ id: 'beto', courseId: 'C2' });
      store.seed({ id: 'other-org', courseId: 'C9' });
    });

    it.each([
      ['a teacher of another course', ana, 'beto'],
      ['another organization', ana, 'other-org'],
      ['an administrator of another organization', otherAdmin, 'mine'],
      ['a student', student, 'mine'],
      ['a guardian', guardian, 'mine'],
      ['nobody’s quiz', ana, 'none'],
    ])('answers %s as if there were no quiz', async (_name, user, id) => {
      for (const call of [
        () => service.findOne(user, id),
        () => service.update(user, id, { title: 'x' }),
        () => service.remove(user, id),
      ]) {
        await expect(call()).rejects.toMatchObject(notFound('Quiz no encontrado'));
      }
      expect(store.writes).toEqual([]);
      expect(store.rows().quizzes.map((q) => q.title)).toEqual(['mine', 'beto', 'other-org']);
    });

    it('lets the teacher of the course now, and an administrator of the organization', async () => {
      store.rows().courses[0].teacherId = 't-beto';
      await expect(service.findOne(ana, 'mine')).rejects.toThrow(NotFoundException);
      expect((await service.findOne(beto, 'mine')).id).toBe('mine');
      expect((await service.findOne(admin, 'mine')).id).toBe('mine');
      await service.remove(admin, 'mine');
      expect(store.rows().quizzes.map((q) => q.id)).toEqual(['beto', 'other-org']);
    });

    it('refuses a session without an organization', async () => {
      await expect(service.findOne(session('u-x', 'TEACHER', null), 'mine')).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('the list (FR-ACA-004.1)', () => {
    beforeEach(() => {
      store.seed({ id: 'a', title: 'Álgebra', updatedAt: new Date('2026-12-03') });
      store.seed({ id: 'b', title: 'Fracciones', updatedAt: new Date('2026-12-02') });
      store.seed({ id: 'c', title: 'Células', courseId: 'C2', updatedAt: new Date('2026-12-04') });
      store.seed({ id: 'z', title: 'Fracciones', courseId: 'C9' });
      store.seedQuestion({ id: 'q1', quizId: 'b', type: 'TEXT', question: '', points: 1.5, position: 0 });
      store.seedQuestion({ id: 'q2', quizId: 'b', type: 'TEXT', question: '', points: null, position: 1 });
      store.seedQuestion({ id: 'q3', quizId: 'b', type: 'TEXT', question: '', points: 2, position: 2 });
    });
    const list = async (query: object = {}, user = ana) => service.findAll(user, query as never);
    const found = async (query: object = {}, user = ana) => (await list(query, user)).data.map((q) => q.id);

    it('shows a teacher their courses’ quizzes, the last saved first', async () => {
      const page = await list();
      expect(page.data).toEqual([
        expect.objectContaining({ id: 'a', questionCount: 0, totalPoints: 0, state: 'DRAFT' }),
        {
          id: 'b',
          title: 'Fracciones',
          course: { id: 'C1', name: 'Matemáticas 7' },
          questionCount: 3,
          totalPoints: 3.5,
          state: 'DRAFT',
          updatedAt: new Date('2026-12-02'),
          shared: false,
        },
      ]);
      expect(page.meta).toMatchObject({ total: 2, page: 1, pageSize: 10, totalPages: 1 });
      expect(await found({}, beto)).toEqual(['c']);
    });

    it('shows an administrator the organization’s, and others nothing', async () => {
      expect(await found({}, admin)).toEqual(['c', 'a', 'b']);
      expect(await found({}, otherAdmin)).toEqual(['z']);
      expect(await found({}, student)).toEqual([]);
      expect(await found({}, guardian)).toEqual([]);
    });

    it('searches by title or course, and filters, inside what the caller reaches', async () => {
      expect(await found({ search: 'fracc' }, admin)).toEqual(['b']);
      expect(await found({ search: 'ciencias' }, admin)).toEqual(['c']);
      expect(await found({ search: 'ciencias' })).toEqual([]);
      expect(await found({ courseId: 'C2' }, admin)).toEqual(['c']);
      expect(await found({ courseId: 'C2' })).toEqual([]);
      expect(await found({ courseId: 'C9' }, admin)).toEqual([]);
      expect(await found({ schoolId: 'SCH2' }, admin)).toEqual(['c']);
      expect(await found({ schoolId: 'SCH9' }, admin)).toEqual([]);
    });

    it('sorts and pages', async () => {
      expect(await found({ orderBy: 'title' }, admin)).toEqual(['c', 'b', 'a']);
      expect(await found({ orderBy: 'course', orderDirection: 'asc' }, admin)).toEqual(['c', 'a', 'b']);
      expect(await found({ orderBy: 'questions', orderDirection: 'desc' }, admin)).toEqual(['b', 'a', 'c']);
      expect(await found({ orderBy: 'updatedAt', orderDirection: 'asc' }, admin)).toEqual(['b', 'a', 'c']);
      expect(await found({ orderBy: 'nonsense' }, admin)).toEqual(['c', 'a', 'b']);
      expect(await found({ page: 2, pageSize: 2 }, admin)).toEqual(['b']);
      expect((await list({ pageSize: 2 }, admin)).meta).toMatchObject({ total: 3, totalPages: 2, hasNextPage: true });
    });
  });

  describe('scheduling (FR-ACA-004.6, .7)', () => {
    // 2027-01-10 12:00 in Panama.
    const now = new Date('2027-01-10T17:00:00.000Z');
    const times = { opensAt: '2027-01-12T08:00', closesAt: '2027-01-12T09:00' };
    let quiz: QuizDetail;

    beforeEach(async () => {
      service = new QuizzesService(store.prisma, { now: () => now });
      quiz = await create();
      store.writes.length = 0;
    });

    const schedule = (classGroupIds: string[], change: object = {}, user = ana) =>
      service.schedule(user, quiz.id, { classGroupIds, ...times, ...change });
    const scheduleOf = (detail: QuizDetail, id: string) => detail.groups.find((g) => g.id === id)?.schedule;
    const stored = () => store.rows().schedules.map((s) => [s.classGroupId, s.opensAt.toISOString(), s.closesAt.toISOString()]);
    const start = (group: string) => store.seedAttempt({ quizId: quiz.id, group });

    it('lists the course’s groups by name, none scheduled', () => {
      expect(quiz).toMatchObject({ state: 'DRAFT', timezone: 'America/Panama', timeLimitMinutes: null, started: false });
      expect(quiz.groups).toEqual([
        { id: 'GA', name: '7° A', inCourse: true, schedule: null },
        { id: 'GB', name: '7° B', inCourse: true, schedule: null },
      ]);
    });

    it('schedules several groups with the school’s clock', async () => {
      const saved = await schedule(['GB', 'GA']);
      expect(saved.state).toBe('SCHEDULED');
      expect(scheduleOf(saved, 'GA')).toEqual({
        opensAt: new Date('2027-01-12T13:00:00Z'),
        closesAt: new Date('2027-01-12T14:00:00Z'),
        state: 'SCHEDULED',
        started: false,
        published: false,
      });
      expect(scheduleOf(saved, 'GB')).toEqual(scheduleOf(saved, 'GA'));
      expect((await service.findAll(ana, {} as never)).data[0].state).toBe('SCHEDULED');
    });

    it('changes one group and leaves the others, then removes one', async () => {
      await schedule(['GA', 'GB']);
      await schedule(['GB'], { closesAt: '2027-01-12T10:00' });
      expect(stored()).toEqual([
        ['GA', '2027-01-12T13:00:00.000Z', '2027-01-12T14:00:00.000Z'],
        ['GB', '2027-01-12T13:00:00.000Z', '2027-01-12T15:00:00.000Z'],
      ]);
      const left = await service.unschedule(ana, quiz.id, 'GA');
      expect(scheduleOf(left, 'GA')).toBeNull();
      expect(left.state).toBe('SCHEDULED');
      expect((await service.unschedule(ana, quiz.id, 'GB')).state).toBe('DRAFT');
      await expect(service.unschedule(ana, quiz.id, 'GB')).rejects.toMatchObject(
        notFound('Este grupo no tiene un horario para este quiz'),
      );
    });

    it('opens at once with an opening in the past, and filters by state', async () => {
      const open = await schedule(['GA'], { opensAt: '2027-01-09T08:00' });
      expect(open.state).toBe('OPEN');
      store.seed({ id: 'past' });
      store.seedSchedule({
        quizId: 'past',
        classGroupId: 'GA',
        opensAt: new Date('2027-01-01T00:00:00Z'),
        closesAt: new Date('2027-01-02T00:00:00Z'),
      });
      const ids = async (state: string) => (await service.findAll(ana, { state } as never)).data.map((q) => q.id);
      expect(await ids('OPEN')).toEqual([quiz.id]);
      // With no written question there is nothing to publish.
      expect(await ids('PUBLISHED')).toEqual(['past']);
      expect(await ids('CLOSED')).toEqual([]);
      store.seedQuestion({ id: 'w', quizId: 'past', type: 'TEXT', question: '<p>a</p>', points: 1, position: 0 });
      expect(await ids('PUBLISHED')).toEqual([]);
      expect(await ids('CLOSED')).toEqual(['past']);
      expect(await ids('SCHEDULED')).toEqual([]);
      expect(await ids('DRAFT')).toEqual([]);
    });

    it.each([
      ['the closing equal to the opening', { closesAt: '2027-01-12T08:00' }, 'El cierre debe ser después de la apertura'],
      ['the closing before the opening', { closesAt: '2027-01-12T07:00' }, 'El cierre debe ser después de la apertura'],
      ['a closing that is past', { opensAt: '2027-01-01T08:00', closesAt: '2027-01-02T08:00' }, 'El cierre debe ser en el futuro'],
      ['a closing that is now', { opensAt: '2027-01-10T08:00', closesAt: '2027-01-10T12:00' }, 'El cierre debe ser en el futuro'],
      ['an impossible date', { opensAt: '2027-02-30T08:00' }, 'La fecha u hora no es válida'],
      ['a time with a zone', { closesAt: '2027-01-12T09:00Z' }, 'La fecha u hora no es válida'],
    ])('refuses %s', async (_name, change, message) => {
      await expect(schedule(['GA'], change)).rejects.toThrow(new BadRequestException(message));
      expect(store.writes).toEqual([]);
    });

    it.each([
      ['a group of another plan', 'GX'],
      ['another organization’s group', 'GZ'],
      ['a group that doesn’t exist', 'G-none'],
    ])('refuses %s, writing nothing for the others', async (_name, group) => {
      await expect(schedule(['GA', group])).rejects.toThrow(new BadRequestException('Un grupo elegido no es de este curso'));
      expect(store.writes).toEqual([]);
      expect(stored()).toEqual([]);
    });

    it.each([
      ['a teacher of another course', beto],
      ['an administrator of another organization', otherAdmin],
      ['a student', student],
      ['a guardian', guardian],
    ])('answers %s as if there were no quiz', async (_name, user) => {
      await schedule(['GA']);
      store.writes.length = 0;
      for (const call of [() => schedule(['GB'], {}, user), () => service.unschedule(user, quiz.id, 'GA')]) {
        await expect(call()).rejects.toMatchObject(notFound('Quiz no encontrado'));
      }
      expect(store.writes).toEqual([]);
      expect(stored()).toHaveLength(1);
    });

    it('refuses an incomplete quiz, saying what is missing', async () => {
      await service.update(ana, quiz.id, { questions: [{ ...sent(quiz)[0], points: null }] });
      store.writes.length = 0;
      await expect(schedule(['GA'])).rejects.toMatchObject({
        status: 400,
        response: {
          message: 'Completa el quiz antes de programarlo',
          issues: [{ code: 'NO_POINTS', question: 0 }],
        },
      });
      expect(store.writes).toEqual([]);
    });

    it('keeps a scheduled quiz complete and in its course', async () => {
      store.rows().courses[1].teacherId = 't-ana';
      await schedule(['GA']);
      const before = copy(store.rows());
      const broken = sent(quiz);
      broken[0].options![1].isCorrect = false;
      for (const input of [{ questions: broken }, { questions: [] }, { title: 'Otro', questions: broken }]) {
        await expect(service.update(ana, quiz.id, input)).rejects.toMatchObject({
          status: 400,
          response: { message: 'Este quiz está programado; no se puede guardar incompleto' },
        });
        expect(store.rows()).toEqual(before);
      }
      await expect(service.update(ana, quiz.id, { courseId: 'C2' })).rejects.toThrow(
        new ConflictException('Este quiz está programado; quita los horarios para cambiar el curso'),
      );
      // The same course, a complete change and, without a schedule, anything.
      await service.update(ana, quiz.id, { courseId: 'C1', title: 'Otro' });
      await service.unschedule(ana, quiz.id, 'GA');
      expect((await service.update(ana, quiz.id, { questions: [] })).questions).toEqual([]);
      expect((await service.update(ana, quiz.id, { courseId: 'C2' })).course.id).toBe('C2');
    });

    it('lists a scheduled group that left the plan, which can only be removed', async () => {
      await schedule(['GA']);
      (store.rows().classGroups.find((g) => g.id === 'GA') as { studyPlanId: string }).studyPlanId = 'P2';
      const detail = await service.findOne(ana, quiz.id);
      expect(detail.groups.map((g) => [g.id, g.inCourse, !!g.schedule])).toEqual([
        ['GA', false, true],
        ['GB', true, false],
      ]);
      await expect(schedule(['GA'])).rejects.toThrow(BadRequestException);
      expect((await service.unschedule(ana, quiz.id, 'GA')).groups.map((g) => g.id)).toEqual(['GB']);
    });

    it('saves and clears the time limit, and a copy takes it without the schedules', async () => {
      await schedule(['GA']);
      expect((await service.update(ana, quiz.id, { timeLimitMinutes: 45 })).timeLimitMinutes).toBe(45);
      expect((await service.update(ana, quiz.id, { title: 'x' })).timeLimitMinutes).toBe(45);
      const made = await service.copy(ana, quiz.id, { title: 'Copia', courseId: 'C1' });
      expect(made).toMatchObject({ timeLimitMinutes: 45, state: 'DRAFT' });
      expect(made.groups.every((g) => !g.schedule)).toBe(true);
      expect((await service.update(ana, quiz.id, { timeLimitMinutes: null })).timeLimitMinutes).toBeNull();
    });

    it('locks what a started group depends on, and leaves the other groups free (BR .5)', async () => {
      await service.update(ana, quiz.id, { timeLimitMinutes: 30 });
      await schedule(['GA', 'GB'], { opensAt: '2027-01-09T08:00' });
      start('GA');
      store.writes.length = 0;

      for (const timeLimitMinutes of [45, null]) {
        await expect(service.update(ana, quiz.id, { timeLimitMinutes })).rejects.toThrow(
          new ConflictException('Un estudiante ya comenzó este quiz; ya no puedes cambiar el tiempo límite'),
        );
      }
      await expect(service.unschedule(ana, quiz.id, 'GA')).rejects.toThrow(
        new ConflictException('Un estudiante de este grupo ya comenzó; no puedes quitar su horario'),
      );
      // Both at once: the started one refuses the change of both.
      await expect(schedule(['GB', 'GA'])).rejects.toThrow(
        new ConflictException('Un estudiante de este grupo ya comenzó; no puedes cambiar la apertura'),
      );
      await expect(schedule(['GA'], { opensAt: '2027-01-09T08:00', closesAt: '2027-01-10T11:00' })).rejects.toThrow(
        new BadRequestException('El cierre debe ser en el futuro'),
      );
      expect(store.writes).toEqual([]);

      // The same limit isn't a change, its closing can move, and the other group can do anything.
      expect((await service.update(ana, quiz.id, { timeLimitMinutes: 30, title: 'y' })).title).toBe('y');
      const later = await schedule(['GA'], { opensAt: '2027-01-09T08:00', closesAt: '2027-01-13T09:00' });
      expect(scheduleOf(later, 'GA')).toMatchObject({ started: true, closesAt: new Date('2027-01-13T14:00:00Z') });
      expect(scheduleOf(later, 'GB')).toMatchObject({ started: false });
      expect(later).toMatchObject({ started: true, state: 'OPEN' });
      await schedule(['GB']);
      expect((await service.unschedule(ana, quiz.id, 'GB')).state).toBe('OPEN');
    });

    it('keeps the stored instant when its time on the school’s clock is sent back', async () => {
      // 01:30 happens twice in New York that day; this is the second time.
      const second = new Date('2027-11-07T06:30:00.000Z');
      store.seed({ id: 'ny', courseId: 'C2' });
      store.seedQuestion({ id: 'qn', quizId: 'ny', type: 'TEXT', question: '<p>a</p>', points: 1, position: 0 });
      store.seedSchedule({ quizId: 'ny', classGroupId: 'GX', opensAt: second, closesAt: new Date('2027-11-08T00:00:00Z') });
      store.seedAttempt({ quizId: 'ny', group: 'GX' });
      await service.schedule(beto, 'ny', { classGroupIds: ['GX'], opensAt: '2027-11-07T01:30', closesAt: '2027-11-09T08:00' });
      expect(store.rows().schedules.find((s) => s.quizId === 'ny')?.opensAt).toEqual(second);
    });

    it('deletes a scheduled quiz nobody has started, with its schedules', async () => {
      await schedule(['GA']);
      await service.remove(ana, quiz.id);
      expect(store.rows().schedules).toEqual([]);
    });
  });
});
