import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, DefaultRole } from './permissions.constants';

/**
 * `prisma/scripts/seed-roles-permissions.ts` is the source of truth for the default roles: it writes them
 * to the database, and the database is what organizations and sign-ups copy. The seed runs `main()` when
 * imported, so this reads its source text instead, and fails when DEFAULT_ROLE_PERMISSIONS drifts from it.
 */
const seed = readFileSync(resolve(__dirname, '../../../../../prisma/scripts/seed-roles-permissions.ts'), 'utf8');

/** Permissions the seed does not define: `prisma/scripts/add-store-permissions.ts` grants them. */
const OUTSIDE_SEED = new Set(['VIEW_STORE', 'MANAGE_STORE']);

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
    const constants = DEFAULT_ROLE_PERMISSIONS[role].filter((p) => !OUTSIDE_SEED.has(p));
    expect([...constants].sort()).toEqual([...roles[role]].sort());
  });

  it('every permission of the seed exists in the constants, and the extras are only the store ones', () => {
    expect([...inSeed].filter((p) => !(ALL_PERMISSIONS as string[]).includes(p))).toEqual([]);
    expect((ALL_PERMISSIONS as string[]).filter((p) => !inSeed.has(p)).sort()).toEqual([...OUTSIDE_SEED].sort());
  });
});
