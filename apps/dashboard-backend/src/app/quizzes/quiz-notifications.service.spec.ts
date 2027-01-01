jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { notificationText } from '@/shared/notification-texts';
import { QuizResultsService } from './quiz-results.service';
import { admin, quizStore, session } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';

const NOW = new Date('2027-01-08T14:00:00Z');
/** School SCH1 is in Panama, UTC-5. */
const TIMES = { opensAt: '2027-01-10T08:00', closesAt: '2027-01-10T10:00' };
const LATER = { opensAt: '2027-01-10T08:00', closesAt: '2027-01-10T11:00' };

describe('the notifications of a quiz (ACA-004-S08) @FR-ACA-004.20', () => {
  let store: ReturnType<typeof quizStore>;
  let service: QuizzesService;
  let results: QuizResultsService;
  let now: Date;
  const clock = { now: () => now };

  /** One written question of C1, whose groups are GA and GB. */
  const seed = (id = 'quiz') => {
    store.seed({ id, title: 'Fracciones' });
    store.seedQuestion({ id: `${id}-q`, quizId: id, type: 'TEXT', question: '<p>a</p>', points: 7, position: 0 });
  };
  const student = (id: string, change: object) =>
    store.rows().students.push({ ...store.rows().students[0], id, userId: `u-${id}`, ...change });

  beforeEach(() => {
    now = NOW;
    store = quizStore();
    service = new QuizzesService(store.prisma, clock);
    results = new QuizResultsService(store.prisma, clock);
    seed();
    // A second one in GA; one without an account; one of GA enrolled only in another course.
    student('s-luis', {});
    student('s-none', { userId: null });
    student('s-other', {});
    store.rows().enrollments.push(
      { courseId: 'C1', studentId: 's-luis', excluded: false },
      { courseId: 'C1', studentId: 's-none', excluded: false },
      { courseId: 'C2', studentId: 's-other', excluded: false },
    );
  });

  const schedule = (times = TIMES, classGroupIds = ['GA'], id = 'quiz') =>
    service.schedule(admin, id, { classGroupIds, ...times });
  const sent = (type = 'QUIZ_SCHEDULED') => store.rows().notifications.filter((n) => n.type === type);
  const to = (type?: string) => sent(type).map((n) => n.recipientId).sort();
  const handIn = (studentId: string, change: object = {}) =>
    store.seedAttempt({
      quizId: 'quiz',
      studentId,
      submittedAt: new Date('2027-01-10T14:30:00Z'),
      gradedAt: new Date('2027-01-10T14:30:00Z'),
      score: 3,
      ...change,
    });

  it('tells the students of the course in that group who have an account, and nobody else', async () => {
    await schedule();

    // Not s-beto (GB), s-exempt (excluded), s-out (not enrolled), s-none, s-other or s-nora (organization 2).
    expect(to()).toEqual(['u-s-luis', 'u-student']);
    // Times come with non-breaking spaces.
    expect({ ...sent()[0], message: sent()[0].message.replace(/\s/g, ' ') }).toMatchObject({
      title: 'Nuevo quiz: «Fracciones»',
      message: 'Matemáticas 7. Abre dom, 10 ene, 8:00 a. m. y cierra dom, 10 ene, 10:00 a. m.',
      params: {
        title: 'Fracciones',
        course: 'Matemáticas 7',
        opensAt: '2027-01-10T13:00:00.000Z',
        closesAt: '2027-01-10T15:00:00.000Z',
        timeZone: 'America/Panama',
      },
      quizScheduleId: 'quiz-GA',
      organizationId: 'org-1',
      link: '/quizzes/quiz/take?org=org-1',
      read: false,
    });
    expect(sent()[0].studentId).toBeUndefined();
  });

  it('replaces them when the times change, unread, and leaves the other group alone', async () => {
    await schedule(TIMES, ['GA', 'GB']);
    for (const row of store.rows().notifications) row.read = true;

    await schedule(LATER, ['GA']);

    expect(to()).toEqual(['u-s-luis', 'u-student', 'u-student-b']);
    const ga = sent().filter((n) => n.quizScheduleId === 'quiz-GA');
    expect(ga.map((n) => [n.read, n.params['closesAt']])).toEqual(Array(2).fill([false, '2027-01-10T16:00:00.000Z']));
    expect(sent().find((n) => n.quizScheduleId === 'quiz-GB')).toMatchObject({ read: true });
  });

  it('changes nothing when the same times are sent again', async () => {
    await schedule();
    const before = store.rows().notifications.map((n) => ({ ...n, read: true }));
    store.rows().notifications.splice(0, before.length, ...before);
    store.writes.length = 0;

    await schedule();

    expect(store.rows().notifications).toEqual(before);
    expect(store.writes.filter((w) => w.startsWith('notification'))).toEqual([]);
  });

  it('takes the old one from who already handed in, and tells them nothing new', async () => {
    await schedule();
    now = new Date('2027-01-10T14:30:00Z');
    handIn('s-sara');

    await schedule(LATER);

    expect(to()).toEqual(['u-s-luis']);
  });

  it('does not tell who is answering it with another group’s times', async () => {
    await schedule(TIMES, ['GB']);
    store.seedAttempt({ quizId: 'quiz', studentId: 's-sara', group: 'GB' });

    await schedule(TIMES, ['GA']);

    expect(to().filter((u) => u === 'u-student')).toEqual([]);
  });

  it('removes them when the schedule is removed, of that group only', async () => {
    await schedule(TIMES, ['GA', 'GB']);

    await service.unschedule(admin, 'quiz', 'GA');

    expect(to()).toEqual(['u-student-b']);
  });

  it('removes them when the quiz is deleted, and not another quiz’s', async () => {
    seed('other');
    await schedule(TIMES, ['GA', 'GB']);
    await schedule(TIMES, ['GA'], 'other');

    await service.remove(admin, 'quiz');

    expect(sent().map((n) => n.quizScheduleId)).toEqual(['other-GA', 'other-GA']);
  });

  it('keeps nothing when the save fails', async () => {
    store.failure.on = 'notification.createMany';

    await expect(schedule()).rejects.toThrow('fail');

    expect(store.rows().schedules).toEqual([]);
  });

  describe('results', () => {
    beforeEach(async () => {
      await schedule(TIMES, ['GA', 'GB']);
      now = new Date('2027-01-10T18:00:00Z');
      handIn('s-sara');
      handIn('s-none');
      handIn('s-beto', { group: 'GB' });
    });

    it('tells who handed it in with that group’s schedule, without any score', async () => {
      await results.publish(admin, 'quiz', 'GA');

      expect(to('QUIZ_RESULTS')).toEqual(['u-student']);
      const [row] = sent('QUIZ_RESULTS');
      expect(row).toMatchObject({
        title: 'Resultados de «Fracciones»',
        message: 'Matemáticas 7. Tu docente publicó los resultados: ya puedes ver tu puntaje.',
        quizScheduleId: 'quiz-GA',
        organizationId: 'org-1',
        link: '/quizzes/quiz/take?org=org-1',
      });
      expect(row.params).toEqual({ title: 'Fracciones', course: 'Matemáticas 7' });
      const english = notificationText(row, 'en');
      for (const text of [row.title, row.message, english.title, english.message]) expect(text).not.toMatch(/\d\s*\/|3|7\.0/);
    });

    it('tells once when published twice', async () => {
      await results.publish(admin, 'quiz', 'GA');
      sent('QUIZ_RESULTS')[0].read = true;

      await results.publish(admin, 'quiz', 'GA');

      expect(sent('QUIZ_RESULTS')).toHaveLength(1);
      expect(sent('QUIZ_RESULTS')[0].read).toBe(true);
    });

    it('is taken back with the results, and only that', async () => {
      await results.publish(admin, 'quiz', 'GA');
      await results.publish(admin, 'quiz', 'GB');

      await results.unpublish(admin, 'quiz', 'GA');

      expect(to('QUIZ_RESULTS')).toEqual(['u-student-b']);
      expect(sent().some((n) => n.quizScheduleId === 'quiz-GA')).toBe(true);
    });

    it('stays when someone who may not take them back tries', async () => {
      await results.publish(admin, 'quiz', 'GA');

      await expect(results.unpublish(session('u-ana', 'TEACHER'), 'quiz', 'GA')).rejects.toMatchObject({ status: 403 });

      expect(to('QUIZ_RESULTS')).toEqual(['u-student']);
    });
  });
});
