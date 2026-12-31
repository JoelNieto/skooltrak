import { countdown, QuizClock, warningFor } from './quiz-clock';
import { mergeAnswers } from './student-quiz-state';

const SERVER = '2026-12-31T12:00:00.000Z';
const at = (minutes: number) => new Date(Date.parse(SERVER) + minutes * 60_000).toISOString();

describe('The clock of an attempt @FR-ACA-004.11 @BR-ACA-004.8', () => {
  it('counts on the server’s time, whatever the device’s says', () => {
    const clock = new QuizClock();
    // The device is an hour behind.
    const device = Date.parse(SERVER) - 3_600_000;
    clock.sync(SERVER, device);
    expect(clock.until(at(30), device)).toBe(30 * 60_000);
    // Asleep for ten minutes: nothing was counted tick by tick.
    expect(clock.until(at(30), device + 10 * 60_000)).toBe(20 * 60_000);
    expect(clock.until(at(30), device + 31 * 60_000)).toBe(-60_000);
  });

  it('warns at five minutes and at one, once each', () => {
    const clock = new QuizClock();
    expect(clock.warning(10 * 60_000)).toBeNull();
    expect(clock.warning(5 * 60_000)).toBe(5);
    expect(clock.warning(4 * 60_000)).toBeNull();
    expect(clock.warning(60_000)).toBe(1);
    expect(clock.warning(30_000)).toBeNull();
    // The closing moved later and the time came round again.
    expect(clock.warning(4 * 60_000)).toBeNull();
    expect(clock.warning(0)).toBeNull();
  });

  it('after a long sleep says only the closer warning', () => {
    const clock = new QuizClock();
    expect(clock.warning(20_000)).toBe(1);
    expect(clock.warning(4 * 60_000)).toBeNull();
  });

  it('writes the time left', () => {
    expect([3_600_000, 3_599_000, 65_000, 500, -1].map(countdown)).toEqual([
      '1:00:00',
      '59:59',
      '1:05',
      '0:01',
      '0:00',
    ]);
    expect([warningFor(300_001), warningFor(300_000), warningFor(60_000)]).toEqual([null, 5, 1]);
  });
});

describe('Answers read again @FR-ACA-004.10', () => {
  it('shows what another device saved, except what is newer here', () => {
    const local = {
      a: { chosen: ['old'], written: '' },
      b: { chosen: [], written: 'mine' },
      c: { chosen: ['cleared elsewhere'], written: '' },
    };
    const server = [
      { questionId: 'a', optionIds: ['new'], text: null },
      { questionId: 'b', optionIds: [], text: 'theirs' },
    ];
    expect(mergeAnswers(local, server, (question) => question === 'b')).toEqual({
      a: { chosen: ['new'], written: '' },
      b: { chosen: [], written: 'mine' },
    });
  });
});
