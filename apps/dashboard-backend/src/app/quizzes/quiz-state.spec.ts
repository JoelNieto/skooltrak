import { QUIZ_STATES, quizState, quizStateWhere, QuizState, scheduleState } from './quiz-state';
import { quizStore } from './quiz-store.fake';

const NOW = new Date('2027-01-12T12:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const HOUR = 3_600_000;

const past = [at(-2 * HOUR), at(-HOUR)];
const open = [at(-HOUR), at(HOUR)];
const future = [at(HOUR), at(2 * HOUR)];

/** Schedules as `[opensAt, closesAt]`, and the state they give at `NOW` with written answers still to publish. */
const CASES: [string, Date[][], QuizState][] = [
  ['no schedule', [], 'DRAFT'],
  ['one to come', [future], 'SCHEDULED'],
  ['one open', [open], 'OPEN'],
  ['one past', [past], 'CLOSED'],
  ['opening now', [[at(0), at(HOUR)]], 'OPEN'],
  ['opening in a millisecond', [[at(1), at(HOUR)]], 'SCHEDULED'],
  ['closing now', [[at(-HOUR), at(0)]], 'CLOSED'],
  ['closing in a millisecond', [[at(-HOUR), at(1)]], 'OPEN'],
  ['open for one and closed for another', [past, open], 'OPEN'],
  ['open for one and to come for another', [future, open], 'OPEN'],
  ['closed for one and to come for another', [past, future], 'SCHEDULED'],
  ['closed for all', [past, past], 'CLOSED'],
  ['to come for all', [future, future], 'SCHEDULED'],
];

/** Every mix of up to three schedules, each past, open, to come or closing now, published or not. */
const times = [past, open, future, [at(-HOUR), at(0)]];
const each = times.flatMap((window) => [false, true].map((published) => ({ window, published })));
const MIXES = [[], ...each.map((a) => [a]), ...each.flatMap((a) => each.map((b) => [a, b]))].concat(
  each.flatMap((a) => each.map((b) => [a, b, { window: past, published: true }])),
);

describe('the state of a quiz (BR-ACA-004.1)', () => {
  const schedulesOf = (windows: Date[][], publishedAt: Date | null = null) =>
    windows.map(([opensAt, closesAt]) => ({ opensAt, closesAt, resultsPublishedAt: publishedAt }));

  it.each(CASES)('%s is %s', (_name, windows, state) => {
    expect(quizState(schedulesOf(windows), true, NOW)).toBe(state);
  });

  it('is published once closed for every group, with every group’s results out', () => {
    // Without written questions the results are out at the closing.
    expect(quizState(schedulesOf([past, past]), false, NOW)).toBe('PUBLISHED');
    expect(quizState(schedulesOf([past, open]), false, NOW)).toBe('OPEN');
    expect(quizState(schedulesOf([past, past], at(0)), true, NOW)).toBe('PUBLISHED');
    const [first] = schedulesOf([past], at(0));
    expect(quizState([first, ...schedulesOf([past])], true, NOW)).toBe('CLOSED');
    expect(quizState([first, ...schedulesOf([future])], true, NOW)).toBe('SCHEDULED');
  });

  it('gives a group’s own state', () => {
    expect(scheduleState({ opensAt: at(0), closesAt: at(HOUR) }, false, NOW)).toBe('OPEN');
    expect(scheduleState({ opensAt: at(1), closesAt: at(HOUR) }, false, NOW)).toBe('SCHEDULED');
    expect(scheduleState({ opensAt: at(-HOUR), closesAt: at(0) }, false, NOW)).toBe('PUBLISHED');
    expect(scheduleState({ opensAt: at(-HOUR), closesAt: at(0) }, true, NOW)).toBe('CLOSED');
    expect(scheduleState({ opensAt: at(-HOUR), closesAt: at(0), resultsPublishedAt: at(0) }, true, NOW)).toBe(
      'PUBLISHED',
    );
  });

  it.each([false, true])('the filter agrees with the state for every mix (written: %s)', async (written) => {
    const store = quizStore();
    const expected = MIXES.map((mix, n) => {
      const quizId = `q${n}`;
      store.seed({ id: quizId });
      const question = { quizId, question: '<p>a</p>', points: 1, position: 0 };
      store.seedQuestion({ ...question, id: `${quizId}-s`, type: 'SINGLE_CHOICE' });
      if (written) store.seedQuestion({ ...question, id: `${quizId}-t`, type: 'TEXT' });
      const schedules = mix.map(({ window: [opensAt, closesAt], published }) => ({
        opensAt,
        closesAt,
        resultsPublishedAt: published ? NOW : null,
      }));
      schedules.forEach((schedule, i) => store.seedSchedule({ quizId, classGroupId: `g${i}`, ...schedule }));
      return [quizId, quizState(schedules, written, NOW)];
    });
    const found = new Map<string, QuizState[]>();
    for (const state of QUIZ_STATES) {
      const quizzes = await store.prisma.quiz.findMany({ where: quizStateWhere(state, NOW), select: { id: true } });
      for (const { id } of quizzes) found.set(id, [...(found.get(id) ?? []), state]);
    }
    expect(expected.map(([id]) => [id, found.get(id)])).toEqual(expected.map(([id, state]) => [id, [state]]));
    expect(new Set(expected.map(([, state]) => state)).size).toBe(written ? 5 : 4);
  });
});
