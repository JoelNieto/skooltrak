import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, DefaultRole } from './permissions.constants';

/**
 * `prisma/scripts/seed-roles-permissions.ts` is the source of truth for the default roles: it writes them
 * to the database, and the database is what organizations and sign-ups copy. The seed runs `main()` when
 * imported, so this reads its source text instead, and fails when DEFAULT_ROLE_PERMISSIONS drifts from it.
 */
const seed = readFileSync(resolve(__dirname, '../../../../../prisma/scripts/seed-roles-permissions.ts'), 'utf8');

function seedPermissions(): string[] {
  const body = /enum Perm \{([\s\S]*?)\n\}/.exec(seed)?.[1] ?? '';
  return [...body.matchAll(/^\s*([A-Z_]+) = '/gm)].map((m) => m[1]);
}

function seedRoles(): Record<string, string[]> {
  const block = seed.slice(seed.indexOf('const DEFAULT_ROLES'), seed.indexOf('// ── Main'));
  const all = seedPermissions();
  const roles: Record<string, string[]> = {};
  for (const chunk of block.split(/\n {2}\{\n/).slice(1)) {
    const name = /name: '([A-Z_]+)'/.exec(chunk)?.[1];
    if (!name) continue;
    roles[name] = chunk.includes('ALL_PERMISSIONS')
      ? all
      : [...chunk.slice(chunk.indexOf('permissions:')).matchAll(/^\s*Perm\.([A-Z_]+),/gm)].map((m) => m[1]);
  }
  return roles;
}

describe('DEFAULT_ROLE_PERMISSIONS vs the seed script', () => {
  const inSeed = new Set(seedPermissions());
  const roles = seedRoles();

  it('parses the seed', () => {
    expect(inSeed.size).toBeGreaterThan(40);
    expect(Object.keys(roles)).toEqual(expect.arrayContaining(['ORG_ADMIN', 'TEACHER', 'STAFF', 'STUDENT', 'PARENT']));
    expect(roles['TEACHER'].length).toBeGreaterThan(10);
  });

  it.each(Object.values(DefaultRole))('%s holds the same permissions as the seeded role', (role) => {
    expect(roles[role]).toBeDefined();
    const constants = DEFAULT_ROLE_PERMISSIONS[role];
    expect([...constants].sort()).toEqual([...roles[role]].sort());
  });

  it('defines exactly the same permissions as the constants', () => {
    expect([...inSeed].filter((p) => !(ALL_PERMISSIONS as string[]).includes(p))).toEqual([]);
    expect((ALL_PERMISSIONS as string[]).filter((p) => !inSeed.has(p))).toEqual([]);
  });

  it('keeps the grants of the add-*-permissions scripts, so re-seeding does not strip them', () => {
    const admins = ['VIEW_STORE', 'MANAGE_STORE', 'VIEW_FINANCIALS', 'MANAGE_FINANCIALS'];
    for (const p of admins) expect(roles['ORG_ADMIN']).toContain(p);
    for (const role of ['TEACHER', 'STUDENT', 'PARENT']) expect(roles[role]).toContain('VIEW_STORE');
    for (const role of ['TEACHER', 'STUDENT', 'PARENT', 'STAFF']) expect(roles[role]).not.toContain('MANAGE_STORE');
  });

  it('STO-001-S03: STAFF and TEACHER can operate a store they manage, STAFF can browse it, buyers cannot operate', () => {
    for (const role of ['TEACHER', 'STAFF']) expect(roles[role]).toContain('OPERATE_STORE');
    expect(roles['STAFF']).toContain('VIEW_STORE');
    expect(roles['ORG_ADMIN']).toContain('OPERATE_STORE');
    for (const role of ['STUDENT', 'PARENT']) expect(roles[role]).not.toContain('OPERATE_STORE');
    expect(DEFAULT_ROLE_PERMISSIONS[DefaultRole.STAFF]).toContain('OPERATE_STORE');
    expect(DEFAULT_ROLE_PERMISSIONS[DefaultRole.STAFF]).not.toContain('MANAGE_STORE');
  });
});
