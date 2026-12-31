import { quizState, quizStateWhere, scheduleState, QUIZ_STATES, QuizState } from './quiz-state';
import { quizStore } from './quiz-store.fake';

const NOW = new Date('2027-01-12T12:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const HOUR = 3_600_000;

const past = [at(-2 * HOUR), at(-HOUR)];
const open = [at(-HOUR), at(HOUR)];
const future = [at(HOUR), at(2 * HOUR)];

/** Schedules as `[opensAt, closesAt]`, and the state they give at `NOW`. */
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

describe('the state of a quiz (BR-ACA-004.1)', () => {
  it.each(CASES)('%s is %s', (_name, schedules, state) => {
    expect(
      quizState(
        schedules.map(([opensAt, closesAt]) => ({ opensAt, closesAt })),
        NOW,
      ),
    ).toBe(state);
  });

  it.each(CASES)('the filter agrees for %s', async (_name, schedules, state) => {
    const store = quizStore();
    store.seed({ id: 'q' });
    schedules.forEach(([opensAt, closesAt], i) =>
      store.seedSchedule({ quizId: 'q', classGroupId: `g${i}`, opensAt, closesAt }),
    );
    const found: QuizState[] = [];
    for (const each of QUIZ_STATES) {
      if (await store.prisma.quiz.count({ where: quizStateWhere(each, NOW) })) found.push(each);
    }
    expect(found).toEqual([state]);
  });

  it('gives a group’s own state', () => {
    expect(scheduleState({ opensAt: at(0), closesAt: at(HOUR) }, NOW)).toBe('OPEN');
    expect(scheduleState({ opensAt: at(-HOUR), closesAt: at(0) }, NOW)).toBe('CLOSED');
    expect(scheduleState({ opensAt: at(1), closesAt: at(HOUR) }, NOW)).toBe('SCHEDULED');
  });
});
