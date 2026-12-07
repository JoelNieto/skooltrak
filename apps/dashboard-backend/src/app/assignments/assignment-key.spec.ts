import { keyPrefix, KEY_PATTERN, nextAssignmentKey, normalizeKey } from './assignment-key';

/**
 * An in-memory stand-in for the sequence table, answering the three statements nextAssignmentKey
 * issues. It records the SQL so the locking pattern can be asserted.
 */
function fakeTx() {
  const last = new Map<string, number>();
  const sql: string[] = [];
  const at = (values: unknown[]) => `${values[0]}|${values[1]}`;
  const tx = {
    $executeRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      sql.push(strings.join('?'));
      if (!last.has(at(values))) last.set(at(values), 0);
      return 1;
    }),
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      sql.push(text);
      if (!text.includes('RETURNING')) return [];
      last.set(at(values), (last.get(at(values)) ?? 0) + 1);
      return [{ last: last.get(at(values)) }];
    }),
  };
  return { tx, sql, last };
}

describe('keyPrefix (BR-ACA-003.1)', () => {
  it.each([
    ['MAT7', 'MAT7'],
    ['mat7', 'MAT7'],
    ['Matemáticas 7°', 'MATEMATICAS7'],
    ['CIE-8 ñandú', 'CIE8NANDU'],
    ['ÁÉÍÓÚ üñ', 'AEIOUUN'],
    ['  mat 7 ', 'MAT7'],
    ['2026', '2026'],
    ['', 'T'],
    ['°- ·', 'T'],
    ['日本語', 'T'],
  ])('%j -> %s', (code, prefix) => {
    expect(keyPrefix(code)).toBe(prefix);
  });
});

describe('key helpers', () => {
  it('recognises a key in a route and normalises it', () => {
    expect(KEY_PATTERN.test('mat7-12')).toBe(true);
    expect(KEY_PATTERN.test('clx1abc')).toBe(false);
    expect(KEY_PATTERN.test('MAT7-')).toBe(false);
    expect(normalizeKey(' mat7-12 ')).toBe('MAT7-12');
  });
});

describe('nextAssignmentKey (BR-ACA-003.2) @FR-ACA-003.1', () => {
  it('counts per school and prefix, from 1', async () => {
    const { tx } = fakeTx();
    const next = (school: string, prefix: string) => nextAssignmentKey(tx as never, school, prefix);
    expect(await next('s1', 'MAT7')).toEqual({ key: 'MAT7-1', keyNumber: 1 });
    expect(await next('s1', 'MAT7')).toEqual({ key: 'MAT7-2', keyNumber: 2 });
    expect(await next('s1', 'CIE8')).toEqual({ key: 'CIE8-1', keyNumber: 1 });
    expect(await next('s2', 'MAT7')).toEqual({ key: 'MAT7-1', keyNumber: 1 });
  });

  it('continues a seeded sequence', async () => {
    const { tx, last } = fakeTx();
    last.set('s1|MAT7', 11);
    expect((await nextAssignmentKey(tx as never, 's1', 'MAT7')).key).toBe('MAT7-12');
  });

  it('keeps counting when a course code is reassigned: the prefix, not the course, owns the sequence', async () => {
    const { tx } = fakeTx();
    // Course A creates MAT-1 and MAT-2, then is renamed MAT7 and course B takes "MAT".
    const keys = [];
    for (const code of ['MAT', 'MAT', 'MAT']) keys.push((await nextAssignmentKey(tx as never, 's1', keyPrefix(code))).key);
    expect(keys).toEqual(['MAT-1', 'MAT-2', 'MAT-3']);
    expect((await nextAssignmentKey(tx as never, 's1', keyPrefix('MAT7'))).key).toBe('MAT7-1');
  });

  it('inserts the row if missing, locks it, then increments it, in that order', async () => {
    const { tx, sql } = fakeTx();
    await nextAssignmentKey(tx as never, 's1', 'MAT7');
    expect(sql).toHaveLength(3);
    expect(sql[0]).toMatch(/INSERT INTO "assignment_key_sequences".*ON CONFLICT \("schoolId", "prefix"\) DO NOTHING/s);
    expect(sql[1]).toMatch(/SELECT .* FOR UPDATE/s);
    expect(sql[2]).toMatch(/UPDATE "assignment_key_sequences".*"last" = "last" \+ 1.*RETURNING "last"/s);
  });
});
