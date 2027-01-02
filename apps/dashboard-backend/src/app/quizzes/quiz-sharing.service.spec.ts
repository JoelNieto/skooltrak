jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { SharedQuizListQueryDto } from './dto/quiz-list-query.dto';
import { admin, ana, beto, carla, guardian, otherAdmin, quizStore, session, student } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';

const notFound = { status: 404, response: expect.objectContaining({ message: 'Quiz no encontrado' }) };
const nora = session('u-nora', 'TEACHER', 'org-2');
const query = (change: Partial<SharedQuizListQueryDto> = {}) => Object.assign(new SharedQuizListQueryDto(), change);
const question = {
  type: 'SINGLE_CHOICE' as const,
  question: '<p>¿1 + 1?</p>',
  points: 2,
  options: [
    { option: '2', isCorrect: true },
    { option: '3', isCorrect: false },
  ],
};
const written = { type: 'TEXT' as const, question: '<p>Explica.</p>', points: 1.5 };

describe('sharing a quiz with the teachers of the school (ACA-004-S10) @FR-ACA-004.24', () => {
  let store: ReturnType<typeof quizStore>;
  let service: QuizzesService;
  let now: Date;

  const course = (id: string, teacherId: string | null, schoolId = 'SCH1', name = id) =>
    store.rows().courses.push({ id, name, organizationId: 'org-1', schoolId, teacherId, studyPlanId: 'P1' });

  beforeEach(() => {
    store = quizStore();
    now = new Date('2027-01-10T12:00:00Z');
    service = new QuizzesService(store.prisma, { now: () => now });
    // Carla teaches at Ana's school; Beto only at another one of the organization.
    course('C4', 't-carla', 'SCH1', 'Arte 7');
  });

  const create = (shared?: boolean, courseId = 'C1', title = 'Fracciones', user = ana) =>
    service.create(user, { title, courseId, questions: [question, written], shared } as never);
  const row = (id: string) => store.rows().quizzes.find((q) => q.id === id);
  const titles = async (user = carla, change: Partial<SharedQuizListQueryDto> = {}) =>
    (await service.findShared(user, query(change))).data.map((q) => q.title);

  describe('turning it on and off', () => {
    it('is private unless said otherwise', async () => {
      const quiz = await create();
      expect(quiz.shared).toBe(false);
      expect(row(quiz.id)?.sharedAt).toBeNull();
      expect(await titles()).toEqual([]);
      await expect(service.findOneShared(carla, quiz.id)).rejects.toMatchObject(notFound);
      await expect(service.copy(carla, quiz.id, { title: 'x', courseId: 'C4' })).rejects.toMatchObject(notFound);
    });

    it('keeps the date it was first shared, until it is turned off', async () => {
      const quiz = await create(true);
      expect(quiz.shared).toBe(true);
      expect(row(quiz.id)?.sharedAt).toEqual(now);
      const first = now;

      now = new Date('2027-01-11T12:00:00Z');
      expect(await service.update(ana, quiz.id, { shared: true })).toMatchObject({ shared: true });
      expect(row(quiz.id)?.sharedAt).toEqual(first);
      expect(await service.update(ana, quiz.id, { title: 'Otro' })).toMatchObject({ shared: true });
      expect(row(quiz.id)?.sharedAt).toEqual(first);

      expect(await service.update(ana, quiz.id, { shared: false })).toMatchObject({ shared: false });
      expect(row(quiz.id)?.sharedAt).toBeNull();
      expect(await service.update(ana, quiz.id, { title: 'Más' })).toMatchObject({ shared: false });
      now = new Date('2027-01-12T12:00:00Z');
      await service.update(ana, quiz.id, { shared: true });
      expect(row(quiz.id)?.sharedAt).toEqual(now);
    });

    it('can change once the quiz is scheduled and started, by its teacher or an administrator', async () => {
      const quiz = await create();
      store.seedSchedule({
        quizId: quiz.id,
        classGroupId: 'GA',
        opensAt: new Date('2027-01-09T13:00:00Z'),
        closesAt: new Date('2027-01-20T13:00:00Z'),
      });
      store.seedAttempt({ quizId: quiz.id });

      expect(await service.update(ana, quiz.id, { shared: true })).toMatchObject({ shared: true, started: true });
      expect(await service.update(admin, quiz.id, { shared: false })).toMatchObject({ shared: false });
      await expect(service.update(carla, quiz.id, { shared: true })).rejects.toMatchObject(notFound);
    });

    it('says in the teacher’s list which are shared', async () => {
      await create(true, 'C1', 'A');
      await create(false, 'C1', 'B');
      const { data } = await service.findAll(ana, Object.assign(new SharedQuizListQueryDto(), { orderBy: 'title' }));
      expect(data.map((q) => [q.title, q.shared])).toEqual([
        ['A', true],
        ['B', false],
      ]);
      expect(Object.keys(data[0]).sort()).toEqual(
        ['course', 'id', 'questionCount', 'shared', 'state', 'title', 'totalPoints', 'updatedAt'],
      );
    });

    it('stays shared when it moves within its school, and is private at another one', async () => {
      course('C5', 't-ana', 'SCH1');
      course('C6', 't-ana', 'SCH2');
      const quiz = await create(true);
      const since = now;
      now = new Date('2027-01-11T12:00:00Z');

      expect(await service.update(ana, quiz.id, { courseId: 'C5' })).toMatchObject({ shared: true });
      expect(row(quiz.id)?.sharedAt).toEqual(since);
      // Whatever `shared` says.
      expect(await service.update(ana, quiz.id, { courseId: 'C6', shared: true })).toMatchObject({ shared: false });
      expect(row(quiz.id)?.sharedAt).toBeNull();
    });
  });

  describe('what a colleague finds and reads', () => {
    it('lists it with its course, teacher, questions and points, and nothing else', async () => {
      const quiz = await create(true);
      const page = await service.findShared(carla, query({ schoolId: 'SCH1' }));
      expect(page.data).toEqual([
        {
          id: quiz.id,
          title: 'Fracciones',
          course: { id: 'C1', name: 'Matemáticas 7' },
          teacher: 'Ana Ríos',
          questionCount: 2,
          totalPoints: 3.5,
          sharedAt: now,
        },
      ]);
      expect(page.meta.total).toBe(1);
      expect(await titles(carla, { schoolId: 'SCH2' })).toEqual([]);
    });

    it('leaves out the quizzes of the courses the caller teaches, and keeps those of a course without a teacher', async () => {
      await create(true, 'C1', 'De Ana');
      await create(true, 'C4', 'De Carla', carla);
      await create(true, 'C3', 'De nadie', admin);
      expect((await titles()).sort()).toEqual(['De Ana', 'De nadie']);
      expect((await service.findShared(carla, query())).data.find((q) => q.title === 'De nadie')?.teacher).toBeNull();
      expect((await titles(ana)).sort()).toEqual(['De Carla', 'De nadie']);
    });

    it('searches the title, the course and the teacher', async () => {
      await create(true, 'C1', 'Fracciones');
      await create(true, 'C3', 'Mapas', admin);
      expect(await titles(carla, { search: 'fracc' })).toEqual(['Fracciones']);
      expect(await titles(carla, { search: 'historia' })).toEqual(['Mapas']);
      expect(await titles(carla, { search: 'ana ríos' })).toEqual(['Fracciones']);
      expect(await titles(carla, { search: 'ríos' })).toEqual(['Fracciones']);
      expect(await titles(carla, { search: 'nadie' })).toEqual([]);
    });

    it('shows the last shared first unless another order is asked for', async () => {
      await create(true, 'C1', 'B');
      now = new Date('2027-01-11T12:00:00Z');
      await create(true, 'C1', 'A');
      expect(await titles()).toEqual(['A', 'B']);
      expect(await titles(carla, { orderBy: 'sharedAt', orderDirection: 'asc' })).toEqual(['B', 'A']);
      expect(await titles(carla, { orderBy: 'title', orderDirection: 'desc' })).toEqual(['B', 'A']);
      expect(await titles(carla, { orderBy: 'updatedAt' })).toEqual(['A', 'B']);
      expect(await titles(carla, { pageSize: 1, page: 2 })).toEqual(['B']);
    });

    it('reads the instructions, questions and right answers, loading nothing else', async () => {
      const quiz = await service.create(ana, {
        title: 'Fracciones',
        courseId: 'C1',
        details: '<p onclick="x()">Lee</p>',
        timeLimitMinutes: 20,
        oneAtATime: true,
        questions: [question, written],
        shared: true,
      });
      store.selects.length = 0;
      const read = await service.findOneShared(carla, quiz.id);
      expect(read).toEqual({
        id: quiz.id,
        title: 'Fracciones',
        details: '<p>Lee</p>',
        course: { id: 'C1', name: 'Matemáticas 7' },
        teacher: 'Ana Ríos',
        timeLimitMinutes: 20,
        oneAtATime: true,
        sharedAt: now,
        questions: quiz.questions,
      });
      expect(Object.keys(store.selects[0] as object).sort()).toEqual(
        ['course', 'details', 'id', 'oneAtATime', 'questions', 'sharedAt', 'timeLimitMinutes', 'title'],
      );
    });

    it('is open to its owner, and to an administrator, whose shared list is empty', async () => {
      const quiz = await create(true);
      await expect(service.findOneShared(ana, quiz.id)).resolves.toMatchObject({ id: quiz.id });
      await expect(service.findOneShared(admin, quiz.id)).resolves.toMatchObject({ id: quiz.id });
      expect(await service.findShared(admin, query())).toMatchObject({ data: [], meta: { total: 0 } });
    });

    it.each([
      ['a teacher of another school of the organization', beto],
      ['a teacher of another organization', nora],
      ['an administrator of another organization', otherAdmin],
      ['a teacher with no record', session('u-new', 'TEACHER')],
      ['a student', student],
      ['a guardian', guardian],
    ])('gives %s none of it', async (_name, user) => {
      const quiz = await create(true);
      expect(await titles(user)).toEqual([]);
      await expect(service.findOneShared(user, quiz.id)).rejects.toMatchObject(notFound);
      await expect(service.copy(user, quiz.id, { title: 'x', courseId: 'C2' })).rejects.toMatchObject(notFound);
    });

    it('is gone for a teacher who stopped teaching at the school', async () => {
      const quiz = await create(true);
      expect(await titles()).toEqual(['Fracciones']);
      store.rows().courses.find((c) => c.id === 'C4')!.teacherId = null;

      expect(await titles()).toEqual([]);
      await expect(service.findOneShared(carla, quiz.id)).rejects.toMatchObject(notFound);
      await expect(service.copy(carla, quiz.id, { title: 'x', courseId: 'C4' })).rejects.toMatchObject(notFound);
    });

    it('is gone once its teacher stops sharing it, and one that doesn’t exist answers the same', async () => {
      const quiz = await create(true);
      await service.update(ana, quiz.id, { shared: false });
      expect(await titles()).toEqual([]);
      await expect(service.findOneShared(carla, quiz.id)).rejects.toMatchObject(notFound);
      await expect(service.findOneShared(carla, 'none')).rejects.toMatchObject(notFound);
    });
  });

  describe('copying it (BR .21)', () => {
    it('makes the colleague’s own private draft, and leaves the original as it was', async () => {
      const source = await create(true);
      store.seedSchedule({
        quizId: source.id,
        classGroupId: 'GA',
        opensAt: new Date('2027-01-09T13:00:00Z'),
        closesAt: new Date('2027-01-20T13:00:00Z'),
      });
      const original = () => {
        const rows = store.rows();
        const questions = rows.questions.filter((q) => q.quizId === source.id);
        return JSON.stringify([
          row(source.id),
          questions,
          rows.options.filter((o) => questions.some((q) => q.id === o.questionId)),
          rows.schedules,
        ]);
      };
      const before = original();

      const made = await service.copy(carla, source.id, { title: 'Copia', courseId: 'C4' });

      expect(made).toMatchObject({ title: 'Copia', course: { id: 'C4' }, shared: false, state: 'DRAFT', started: false });
      expect(made.questions.map((q) => [q.type, q.question, q.points, q.options.map((o) => [o.option, o.isCorrect])])).toEqual(
        source.questions.map((q) => [q.type, q.question, q.points, q.options.map((o) => [o.option, o.isCorrect])]),
      );
      expect(row(made.id)?.teacherId).toBe('t-carla');
      expect(original()).toBe(before);

      // What happens to the original afterwards doesn't reach the copy.
      await service.update(ana, source.id, { title: 'Cambiado', shared: false });
      store.rows().schedules = [];
      await service.remove(ana, source.id);
      await expect(service.findOne(carla, made.id)).resolves.toMatchObject({ title: 'Copia', questions: made.questions });
    });

    it('goes only to a course the caller teaches', async () => {
      const source = await create(true);
      await expect(service.copy(carla, source.id, { title: 'x', courseId: 'C1' })).rejects.toMatchObject({
        status: 404,
        response: expect.objectContaining({ message: 'Curso no encontrado' }),
      });
    });

    it('is private when the copy is of one’s own shared quiz too', async () => {
      const source = await create(true);
      expect(await service.copy(ana, source.id, { title: 'x', courseId: 'C1' })).toMatchObject({ shared: false });
    });
  });
});
