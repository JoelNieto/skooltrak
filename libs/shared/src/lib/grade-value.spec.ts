import { gradeFromPoints, NOT_A_NUMBER, ONE_DECIMAL, parseCell, scoreError } from './grade-value';

const scale = { minimum: 1, maximum: 5 };

describe('grade values (ASM-001 BR .2)', () => {
  it.each([
    ['', null],
    [' 4 ', 4],
    ['4.5', 4.5],
    ['4,5', 4.5],
    ['1', 1],
    ['5.0', 5],
  ])('accepts %j', (text, score) => {
    expect(parseCell(text, scale)).toEqual({ score, excused: false, error: null });
  });

  it.each(['EX', 'ex', ' Ex '])('excuses with %j (BR .3)', (text) => {
    expect(parseCell(text, scale)).toEqual({ score: null, excused: true, error: null });
  });

  it.each([
    ['7', 'Entre 1 y 5'],
    ['0.9', 'Entre 1 y 5'],
    ['4.25', ONE_DECIMAL],
    ['abc', NOT_A_NUMBER],
    ['4,5,1', NOT_A_NUMBER],
    ['EXX', NOT_A_NUMBER],
  ])('refuses %j: %s', (text, error) => {
    expect(parseCell(text, scale)).toEqual({ score: null, excused: false, error });
  });

  it('checks scores the API receives', () => {
    expect(scoreError(3.3, scale)).toBeNull();
    expect(scoreError(4.05, scale)).toBe(ONE_DECIMAL);
    expect(scoreError(Number.NaN, scale)).toBe(NOT_A_NUMBER);
  });
});

describe('from points to a grade (ACA-004 BR .15) @FR-ACA-004.18', () => {
  const hundred = { minimum: 0, maximum: 100 };

  it.each([
    [10, 20, scale, 3],
    [14, 20, scale, 3.8],
    [0, 20, scale, 1],
    [20, 20, scale, 5],
    [0, 7.5, hundred, 0],
    [7.5, 7.5, hundred, 100],
    // Exact halves go up: 3.35, 1.05, 33.35 and 0.05.
    [23.5, 40, scale, 3.4],
    [0.5, 40, scale, 1.1],
    [66.7, 200, hundred, 33.4],
    [0.5, 1000, hundred, 0.1],
    // Just under a half stays down.
    [23.4, 40, scale, 3.3],
    [2, 3, scale, 3.7],
  ])('%s of %s on %j is %s', (points, total, on, grade) => {
    expect(gradeFromPoints(points, total, on)).toBe(grade);
  });

  it('stays inside a scale whose ends have two decimals', () => {
    const odd = { minimum: 1.25, maximum: 4.75 };
    expect(gradeFromPoints(0, 10, odd)).toBe(1.3);
    expect(gradeFromPoints(10, 10, odd)).toBe(4.7);
  });

  it('gives nothing without a total', () => {
    expect(gradeFromPoints(0, 0, scale)).toBeNull();
  });

  it('gives a score the gradebook takes, whatever the points, and never a lower one for more points', () => {
    const scales = [scale, hundred, { minimum: 0, maximum: 5 }, { minimum: 1, maximum: 7 }, { minimum: 1.25, maximum: 4.75 }];
    const wrong: unknown[] = [];
    for (const on of scales) {
      for (let total = 0.5; total <= 60; total += 0.5) {
        let last = -Infinity;
        for (let points = 0; points <= total; points += 0.5) {
          const grade = gradeFromPoints(points, total, on) as number;
          if (scoreError(grade, on) !== null || grade < last) wrong.push([points, total, on, grade]);
          last = grade;
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
