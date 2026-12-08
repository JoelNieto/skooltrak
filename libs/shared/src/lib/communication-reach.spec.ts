import { reachText } from './communication';

describe('reachText (COM-005 FR .6, BR .4)', () => {
  it('names both sides', () => {
    expect(reachText({ students: 31, parents: 54 })).toBe('Llega a 31 estudiantes y 54 acudientes');
  });

  it('leaves out a side with no audience', () => {
    expect(reachText({ students: 58, parents: null })).toBe('Llega a 58 estudiantes');
    expect(reachText({ students: null, parents: 4 })).toBe('Llega a 4 acudientes');
  });

  it('uses the singular for one and keeps a zero', () => {
    expect(reachText({ students: 1, parents: 1 })).toBe('Llega a 1 estudiante y 1 acudiente');
    expect(reachText({ students: 0, parents: 0 })).toBe('Llega a 0 estudiantes y 0 acudientes');
  });

  it('is null for members and when nobody is in the audience', () => {
    expect(reachText(null)).toBeNull();
    expect(reachText(undefined)).toBeNull();
    expect(reachText({ students: null, parents: null })).toBeNull();
  });
});
