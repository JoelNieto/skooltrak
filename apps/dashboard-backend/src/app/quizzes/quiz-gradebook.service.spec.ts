jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../grades/homeroom-alerts', () => ({ alertInBackground: jest.fn() }));

import { GradeAccessService } from '../grades/grade-access.service';
import { alertInBackground } from '../grades/homeroom-alerts';
import { REASON_REQUIRED } from '../grades/grade-revisions';
import { QuizGradebookService } from './quiz-gradebook.service';
import { admin, ana, beto, guardian, otherAdmin, quizStore, student } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';

/** School SCH1 is in Panama, UTC-5; its periods and the course's categories are the store's. */
const OPENS = new Date('2027-01-10T13:00:00Z');
const CLOSES = new Date('2027-01-10T15:00:00Z');
const NOW = new Date('2027-01-11T15:00:00Z');
const SETTINGS = { counts: true, bucketId: 'B-exams', periodId: 'T1' };

const refused = (status: number, message: string) => ({ status, response: expect.objectContaining({ message }) });
const CHANGED = {
  status: 409,
  response: expect.objectContaining({
    code: 'QUIZ_GRADES_CHANGED',
    message: 'Las notas cambiaron mientras decidías; revísalas antes de enviar',
  }),
};

describe('quiz scores to the gradebook (ACA-004-S07) @FR-ACA-004.18 @FR-ACA-004.19', () => {
  let store: ReturnType<typeof quizStore>;
  let service: QuizGradebookService;
  let quizzes: QuizzesService;
  const clock = { now: () => NOW };

  /** A quiz of C1 worth 4 points, for 7° A and 7° B, both closed. Sara (7° A) got 2; Beto (7° B) didn't take it. */
  const seed = ({ written = false, settings = SETTINGS as object, published = [] as string[] } = {}) => {
    store.seed({ id: 'quiz', title: 'Fracciones', ...settings });
    store.seedQuestion({ id: 'one', quizId: 'quiz', type: 'SINGLE_CHOICE', question: 'a', points: 2, position: 0 });
    store.seedQuestion({ id: 'two', quizId: 'quiz', type: written ? 'TEXT' : 'SINGLE_CHOICE', question: 'b', points: 2, position: 1 });
    for (const classGroupId of ['GA', 'GB']) {
      store.seedSchedule({
        quizId: 'quiz',
        classGroupId,
        opensAt: OPENS,
        closesAt: CLOSES,
        resultsPublishedAt: published.includes(classGroupId) ? NOW : null,
      });
    }
    handedIn('s-sara', 'GA', 2);
  };
  const handedIn = (studentId: string, group: string, score: number) =>
    store.seedAttempt({ quizId: 'quiz', studentId, group, score, submittedAt: OPENS, gradedAt: OPENS });

  beforeEach(() => {
    jest.mocked(alertInBackground).mockClear();
    store = quizStore();
    service = new QuizGradebookService(store.prisma, new GradeAccessService(store.prisma), clock);
    quizzes = new QuizzesService(store.prisma, clock);
  });

  const read = (user = ana) => service.gradebook(user, 'quiz');
  /** Sends what the list shows, of everyone or of those given. */
  const send = async (reason?: string, only?: string[], user = ana) => {
    const { cells } = await read(user);
    const chosen = cells.filter((c) => !only || only.includes(c.studentId));
    return service.send(user, 'quiz', {
      cells: chosen.map(({ studentId, grade, version }) => ({ studentId, grade, version })),
      ...(reason !== undefined && { reason }),
    });
  };
  const column = () => store.rows().columns[0];
  const scoreOf = (studentId: string) => store.rows().scores.find((s) => s.studentId === studentId);
  /** A change made in the gradebook, which moves the cell's version. */
  const edit = (studentId: string, change: object) =>
    Object.assign(scoreOf(studentId) as object, change, { updatedAt: new Date('2027-03-01T00:00:00Z') });

  describe('what would be sent', () => {
    it('lists the settings, the choices and each score as a grade', async () => {
      seed({ settings: {} });
      expect(await read()).toMatchObject({
        counts: false,
        bucketId: null,
        periodId: null,
        buckets: [
          { id: 'B-daily', name: 'Apreciación' },
          { id: 'B-exams', name: 'Exámenes' },
        ],
        periods: [
          { id: 'T0', name: 'Trimestre 0', writable: false },
          { id: 'T1', writable: true },
          { id: 'T2', writable: true },
        ],
        proposedPeriodId: 'T1',
        column: null,
        scale: { minimum: 1, maximum: 5 },
        totalPoints: 4,
        groups: [
          { id: 'GA', name: '7° A', published: true },
          { id: 'GB', name: '7° B', published: true },
        ],
        canSend: false,
        reasons: ['NOT_COUNTING'],
        reasonRequired: false,
        cells: [
          {
            studentId: 's-sara',
            firstName: 'Sara',
            fatherName: 'Zamora',
            motherName: null,
            classGroupId: 'GA',
            points: 2,
            grade: 3,
            current: null,
            version: null,
            change: 'NEW',
          },
        ],
        notTaken: 1,
        notEnrolled: 0,
      });
      expect((await read(admin)).periods[0].writable).toBe(true);
    });

    it('proposes the period of the latest closing date on the school’s calendar, both ends included', async () => {
      seed();
      const closing = async (iso: string) => {
        store.rows().schedules[1].closesAt = new Date(iso);
        return (await read()).proposedPeriodId;
      };
      // 2 April at 22:00 in Panama.
      expect(await closing('2027-04-03T03:00:00Z')).toBe('T1');
      expect(await closing('2027-04-05T05:00:00Z')).toBe('T2');
      expect(await closing('2027-04-03T15:00:00Z')).toBeNull();
      store.rows().schedules.length = 0;
      expect((await read()).proposedPeriodId).toBeNull();
    });

    it.each([
      ['no category', { counts: true, bucketId: null, periodId: 'T1' }, ['NO_CATEGORY']],
      ['a category of another course', { counts: true, bucketId: 'B-other', periodId: 'T1' }, ['NO_CATEGORY']],
      ['a period of another year', { counts: true, bucketId: 'B-exams', periodId: 'T-old' }, ['NO_PERIOD']],
      ['a period in review', { counts: true, bucketId: 'B-exams', periodId: 'T0' }, ['PERIOD_LOCKED']],
      ['everything set', SETTINGS, []],
    ])('says why it can’t be sent: %s', async (_name, settings, reasons) => {
      seed({ settings });
      expect(await read()).toMatchObject({ reasons, canSend: !reasons.length });
    });

    it('says when there is no scale, nothing published or no scores', async () => {
      seed({ written: true });
      expect(await read()).toMatchObject({ reasons: ['NOTHING_PUBLISHED'], cells: [], notTaken: 0 });
      store.rows().schedules[1].resultsPublishedAt = NOW;
      expect(await read()).toMatchObject({ reasons: ['NO_SCORES'], cells: [], notTaken: 1 });
      store.rows().scale = null;
      expect(await read()).toMatchObject({ reasons: ['NO_SCALE'], scale: null, cells: [] });
    });

    it('only counts who left the course, and who didn’t hand in', async () => {
      seed();
      handedIn('s-out', 'GA', 4);
      handedIn('s-exempt', 'GA', 4);
      store.rows().inactive.push('s-beto');
      expect(await read()).toMatchObject({ notEnrolled: 2, notTaken: 0, cells: [{ studentId: 's-sara' }] });
    });
  });

  describe('the settings', () => {
    it('saves and clears them', async () => {
      seed({ settings: {} });
      expect(await service.settings(ana, 'quiz', SETTINGS)).toMatchObject({ ...SETTINGS, canSend: true });
      const off = await service.settings(ana, 'quiz', { counts: false, bucketId: 'B-exams', periodId: 'T1' });
      expect(off).toMatchObject({ counts: false, bucketId: null, periodId: null });
    });

    it.each([
      [{ counts: true, periodId: 'T1' }, 'Para que el quiz cuente para la nota, elige su categoría y periodo'],
      [{ counts: true, bucketId: 'B-exams' }, 'Para que el quiz cuente para la nota, elige su categoría y periodo'],
      [{ counts: true, bucketId: 'B-other', periodId: 'T1' }, 'La categoría no es de este curso'],
      [{ counts: true, bucketId: 'B-exams', periodId: 'T-old' }, 'El periodo no es del año escolar actual de la escuela'],
    ])('refuses %j', async (input, message) => {
      seed({ settings: {} });
      await expect(service.settings(ana, 'quiz', input)).rejects.toMatchObject(refused(400, message));
      expect(store.writes).toEqual([]);
    });

    it('no longer changes them once there is a column', async () => {
      seed();
      await send();
      await expect(service.settings(ana, 'quiz', { counts: false })).rejects.toMatchObject(
        refused(409, expect.stringContaining('ya tiene una columna')),
      );
    });
  });

  describe('sending', () => {
    it('makes a draft column with the quiz’s title and closing date, and a row for each student', async () => {
      seed();
      const after = await send();
      expect(column()).toMatchObject({
        title: 'Fracciones',
        courseId: 'C1',
        bucketId: 'B-exams',
        periodId: 'T1',
        date: new Date('2027-01-10T12:00:00Z'),
        published: false,
        quizId: 'quiz',
      });
      expect(store.rows().scores.map((s) => [s.studentId, s.score])).toEqual([
        ['s-sara', 3],
        ['s-beto', null],
      ]);
      expect(after).toMatchObject({
        column: { title: 'Fracciones', published: false, bucket: { name: 'Exámenes' }, period: { id: 'T1' } },
        canSend: true,
        cells: [{ studentId: 's-sara', change: 'SAME', current: { score: 3, excused: false } }],
      });
      expect(alertInBackground).not.toHaveBeenCalled();
    });

    it('adds a group published later to the same column', async () => {
      seed({ written: true, published: ['GA'] });
      await send();
      handedIn('s-beto', 'GB', 3);
      store.rows().schedules[1].resultsPublishedAt = NOW;
      expect((await read()).cells.map((c) => [c.studentId, c.grade, c.change])).toEqual([
        ['s-beto', 4, 'NEW'],
        ['s-sara', 3, 'SAME'],
      ]);
      await send();
      expect(store.rows().columns).toHaveLength(1);
      expect(scoreOf('s-beto')?.score).toBe(4);
    });

    it('keeps what was sent when the results are taken back', async () => {
      seed({ written: true, published: ['GA'] });
      await send();
      store.rows().schedules[0].resultsPublishedAt = null;
      expect(await read()).toMatchObject({ cells: [], reasons: ['NOTHING_PUBLISHED'] });
      expect(scoreOf('s-sara')?.score).toBe(3);
    });

    it.each([
      ['a changed score', { score: 4.5 }],
      ['an excused cell', { score: null, excused: true }],
    ])('replaces %s only when chosen, and keeps its comment', async (_name, change) => {
      seed();
      await send();
      edit('s-sara', { ...change, comments: 'Bien' });
      expect((await read()).cells[0]).toMatchObject({ change: 'REPLACES', current: change });
      await send();
      expect(scoreOf('s-sara')).toMatchObject({ score: 3, excused: false, comments: 'Bien' });
      expect(store.rows().scoreRevisions).toEqual([]);
    });

    it('fills a cell emptied in the gradebook as a new one', async () => {
      seed();
      await send();
      edit('s-sara', { score: null });
      expect((await read()).cells[0]).toMatchObject({ change: 'NEW', current: { score: null, excused: false } });
    });

    it.each([
      ['another grade', { grade: 3.1, version: null }],
      ['a version the cell doesn’t have', { grade: 3, version: NOW.toISOString() }],
      ['a student with nothing to send', { studentId: 's-beto', grade: 3, version: null }],
    ])('refuses it all with %s', async (_name, change) => {
      seed();
      await expect(
        service.send(ana, 'quiz', { cells: [{ studentId: 's-sara', ...change }] }),
      ).rejects.toMatchObject(CHANGED);
      expect(store.writes).toEqual([]);
    });

    it('refuses a cell changed since it was read, with the others', async () => {
      seed();
      handedIn('s-beto', 'GB', 3);
      await send();
      const { cells } = await read();
      edit('s-sara', { score: 5 });
      await expect(service.send(ana, 'quiz', { cells })).rejects.toMatchObject(CHANGED);
      expect(scoreOf('s-sara')?.score).toBe(5);
    });

    it('asks for a reason in a published column, keeps a revision and tells the homeroom', async () => {
      seed();
      await send();
      column().published = true;
      // The same cells again change nothing and need no reason.
      expect(await read()).toMatchObject({ reasonRequired: true });
      store.writes.length = 0;
      await send();
      expect(store.writes).toEqual([]);

      edit('s-sara', { score: 5 });
      for (const reason of [undefined, 'no', 'x'.repeat(301)]) {
        await expect(send(reason)).rejects.toMatchObject(refused(400, REASON_REQUIRED));
      }
      await send('  Se corrigió la clave  ');
      expect(store.rows().scoreRevisions).toMatchObject([
        { previousScore: 5, score: 3, excused: false, reason: 'Se corrigió la clave', changedById: 'u-ana' },
      ]);
      expect(alertInBackground).toHaveBeenCalledWith(store.prisma, column().id, {
        studentIds: ['s-sara'],
        actorUserId: 'u-ana',
      });
    });

    it('refuses in a period that takes no more grades, as the gradebook does', async () => {
      seed({ settings: { ...SETTINGS, periodId: 'T0' } });
      const locked = refused(409, 'El periodo Trimestre 0 ya no admite cambios. Pide a la administración que lo modifique.');
      await expect(send()).rejects.toMatchObject(locked);
      await send(undefined, undefined, admin);
      expect(column().periodId).toBe('T0');
      store.rows().closedPeriods.push('T0');
      expect(await read(admin)).toMatchObject({ reasons: ['PERIOD_CLOSED'] });
      await expect(send(undefined, undefined, admin)).rejects.toMatchObject(
        refused(409, 'El periodo Trimestre 0 está cerrado'),
      );
    });

    it.each([
      [{}, 409, 'Marca que el quiz cuenta para la nota y elige su categoría y periodo'],
      [{ ...SETTINGS, bucketId: null }, 409, 'Marca que el quiz cuenta para la nota y elige su categoría y periodo'],
    ])('refuses a quiz set as %j', async (settings, status, message) => {
      seed({ settings });
      await expect(send()).rejects.toMatchObject(refused(status, message));
      expect(store.writes).toEqual([]);
    });

    it('refuses without a scale, and a repeated student', async () => {
      seed();
      const cell = { studentId: 's-sara', grade: 3, version: null };
      await expect(service.send(ana, 'quiz', { cells: [cell, cell] })).rejects.toMatchObject(
        refused(400, 'Un estudiante está repetido'),
      );
      store.rows().scale = null;
      await expect(service.send(ana, 'quiz', { cells: [cell] })).rejects.toMatchObject(
        refused(400, 'El curso no tiene una escala de notas configurada'),
      );
    });

    it('makes a new column after the old one was deleted in the gradebook', async () => {
      seed();
      await send();
      const first = column().id;
      store.rows().columns.length = 0;
      store.rows().scores.length = 0;
      await send();
      expect(column().id).not.toBe(first);
    });
  });

  it.each([
    ['another teacher', beto],
    ['another organization', otherAdmin],
    ['a student', student],
    ['a guardian', guardian],
  ])('is a quiz that doesn’t exist for %s, on the three routes', async (_name, user) => {
    seed();
    for (const call of [
      () => service.gradebook(user, 'quiz'),
      () => service.settings(user, 'quiz', SETTINGS),
      () => service.send(user, 'quiz', { cells: [{ studentId: 's-sara', grade: 3, version: null }] }),
    ]) {
      await expect(call()).rejects.toMatchObject(refused(404, 'Quiz no encontrado'));
    }
    expect(store.writes).toEqual([]);
  });

  describe('around it', () => {
    const settingsOf = (id: string) => {
      const { counts, bucketId, periodId } = store.rows().quizzes.find((q) => q.id === id) as never as Record<string, unknown>;
      return { counts, bucketId, periodId };
    };
    const NONE = { counts: false, bucketId: null, periodId: null };

    it('starts a copy without counting', async () => {
      seed();
      const copy = await quizzes.copy(ana, 'quiz', { title: 'Copia', courseId: 'C1' });
      expect(settingsOf(copy.id)).toEqual(NONE);
      expect(settingsOf('quiz')).toEqual(SETTINGS);
    });

    it('resets the settings and lets the column go when the course changes, and not otherwise', async () => {
      seed();
      await send();
      store.rows().schedules.length = 0;
      store.rows().attempts.length = 0;
      await quizzes.update(admin, 'quiz', { title: 'Otro', courseId: 'C1' });
      expect([settingsOf('quiz'), column().quizId]).toEqual([SETTINGS, 'quiz']);
      await quizzes.update(admin, 'quiz', { courseId: 'C2' });
      expect([settingsOf('quiz'), column().quizId, column().title]).toEqual([NONE, null, 'Fracciones']);
    });

    it('keeps the column of a deleted quiz', async () => {
      seed();
      await send();
      store.rows().attempts.length = 0;
      await quizzes.remove(ana, 'quiz');
      expect(store.rows().columns).toMatchObject([{ title: 'Fracciones', quizId: null }]);
    });
  });
});
