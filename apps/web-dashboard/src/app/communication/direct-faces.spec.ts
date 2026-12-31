import { DirectConversationSummary, DirectMessage, SCHOOL_STAFF } from '@/shared';
import { counterpartFace, crestFace, personFace, studentChip, studentFace, threadRuns } from './direct-faces';
import { directEs } from './i18n/direct.es';
import type { DirectT } from './i18n/direct.texts';

const school = { id: 'S1', name: 'Colegio San Agustín', logoUrl: 'https://cdn/logo.png', primaryColor: '#0000ff' };
const msg = (id: string, mine: boolean): DirectMessage => ({
  id,
  body: id,
  mine,
  sender: { id: mine ? 'me' : 'them', name: mine ? 'Yo' : 'Ellos', imageUrl: null, color: null },
  createdAt: '2026-12-01T10:00:00Z',
  readByCounterpart: false,
});

const t: DirectT = (key, params) =>
  (directEs[key as 'about' | 'aboutGroup'] as string).replace(/\{\{ (\w+) \}\}/g, (_, name) => String(params?.[name]));

describe('direct faces', () => {
  it('draws a person from their photo and colour token, else initials on a stable token (FR .1, BR .8)', () => {
    expect(personFace({ id: 'u1', name: 'Marta Herrera', imageUrl: 'https://cdn/m.png', color: 'hsl(210, 70%, 70%)' })).toEqual({
      name: 'Marta Herrera',
      src: 'https://cdn/m.png',
      color: 'amber',
      shape: 'circle',
    });
    const none = personFace({ id: 'u1', name: 'Marta Herrera', imageUrl: null, color: null });
    expect(none.src).toBeUndefined();
    expect(none.color).toBe(personFace({ id: 'u1', name: 'Marta Herrera' }).color);
  });

  it("shows the school's crest, square, for the school-inbox staff side @FR-COM-006.3", () => {
    expect(crestFace(school)).toEqual({ name: 'Colegio San Agustín', src: 'https://cdn/logo.png', color: 'green', shape: 'square' });
    expect(counterpartFace({ counterpart: SCHOOL_STAFF, school })).toMatchObject({ shape: 'square', name: 'Colegio San Agustín', src: 'https://cdn/logo.png' });
    expect(crestFace({ ...school, logoUrl: null }).src).toBeUndefined();
  });

  it('keeps a person circle for a teacher conversation, even with a school', () => {
    const c = { counterpart: { id: 'u-t', name: 'Tomás', imageUrl: null, color: null }, school } as Pick<DirectConversationSummary, 'counterpart' | 'school'>;
    expect(counterpartFace(c).shape).toBe('circle');
  });

  it("draws the student's corner avatar and the header chip @FR-COM-006.2", () => {
    expect(studentFace({ id: 'st-1', name: 'Sofía Herrera', imageUrl: null, color: 'hsl(100, 70%, 70%)' })).toMatchObject({ name: 'Sofía Herrera', src: undefined, color: 'rose' });
    expect(studentChip({ name: 'Sofía Herrera', group: '6.° A' }, t)).toBe('Sobre Sofía Herrera · 6.° A');
    expect(studentChip({ name: 'Sofía Herrera', group: null }, t)).toBe('Sobre Sofía Herrera');
  });

  it("marks the first message of each run of the other side's; own messages none @FR-COM-006.1", () => {
    const runs = threadRuns([msg('a', false), msg('b', false), msg('c', true), msg('d', true), msg('e', false), msg('f', true), msg('g', false)], 'es');
    expect(runs.map((r) => [r.message.id, r.firstOfRun])).toEqual([
      ['a', true],
      ['b', false],
      ['c', false],
      ['d', false],
      ['e', true],
      ['f', false],
      ['g', true],
    ]);
    expect(threadRuns([], 'es')).toEqual([]);
  });

  it('starts a new run and a separator on each day, and marks the last of a run @FR-COM-006.1', () => {
    const now = new Date(2026, 11, 8, 12);
    const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
    const m = (id: string, mine: boolean, createdAt: string): DirectMessage => ({ ...msg(id, mine), createdAt });
    const runs = threadRuns([m('a', false, at(7, 9)), m('b', false, at(7, 10)), m('c', false, at(8, 9)), m('d', true, at(8, 10))], 'es', now);
    expect(runs.map((r) => [r.message.id, r.dayLabel, r.firstOfRun, r.lastOfRun])).toEqual([
      ['a', 'Ayer', true, false],
      ['b', null, false, true],
      ['c', 'Hoy', true, true],
      ['d', null, false, false],
    ]);
  });
});
