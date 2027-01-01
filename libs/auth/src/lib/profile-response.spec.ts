import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Every statement the real Prisma client sends, answered by a stand-in database with one row per query. */
const db = vi.hoisted(() => ({ statements: [] as string[] }));

vi.mock('@prisma/adapter-pg', async () => {
  const { ColumnTypeEnum } = await import('@prisma/driver-adapter-utils');
  const { readFileSync } = await import('node:fs');
  const schema = readFileSync(new URL('../../../../prisma/schema.prisma', import.meta.url), 'utf8');

  /** The stand-in value of each column that isn't text, read from the schema: `table.column` → type and value. */
  const scalars: Record<string, { type: number; value: unknown }> = {
    Boolean: { type: ColumnTypeEnum.Boolean, value: false },
    DateTime: { type: ColumnTypeEnum.DateTime, value: '2026-01-01T00:00:00.000Z' },
    Int: { type: ColumnTypeEnum.Int32, value: 1 },
  };
  for (const [, name, values] of schema.matchAll(/^enum (\w+) \{([^}]*)\}/gm)) {
    const first = values.split('\n').map((line) => line.trim()).find((line) => /^\w/.test(line));
    scalars[name] = { type: ColumnTypeEnum.Enum, value: first?.split(' ')[0] };
  }
  const typed = new Map<string, { type: number; value: unknown }>();
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    const table = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? model;
    for (const [, field, type] of body.matchAll(/^\s+(\w+)\s+(\w+)/gm)) {
      if (scalars[type]) typed.set(`${table}.${field}`, scalars[type]);
    }
  }

  function answer(sql: string) {
    db.statements.push(sql);
    const list = sql.startsWith('SELECT') ? sql.slice(6, sql.indexOf(' FROM ')) : (sql.split(' RETURNING ')[1] ?? '');
    const selected = list.split(', ').map((column) => [...column.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    const columns = selected.map(
      (path) => typed.get(path.slice(-2).join('.')) ?? { type: ColumnTypeEnum.Text, value: 'x' },
    );
    return {
      columnNames: selected.map((path) => path.at(-1) as string),
      columnTypes: columns.map((c) => c.type),
      rows: [columns.map((c) => c.value)],
    };
  }

  const connection = {
    provider: 'postgres',
    adapterName: '@prisma/adapter-pg',
    queryRaw: async ({ sql }: { sql: string }) => answer(sql),
    executeRaw: async ({ sql }: { sql: string }) => (db.statements.push(sql), 1),
    executeScript: async () => undefined,
    startTransaction: async () => ({
      ...connection,
      options: { usePhantomQuery: true },
      commit: async () => undefined,
      rollback: async () => undefined,
    }),
    dispose: async () => undefined,
  };
  return {
    PrismaPg: class {
      provider = 'postgres';
      adapterName = '@prisma/adapter-pg';
      connect = async () => connection;
    },
  };
});
vi.mock('./better-auth', () => ({ auth: { api: {} }, verifyMagicLinkInternally: vi.fn() }));
vi.mock('./resend.service', () => ({ INVITED_ROLE_NAMES: {}, sendEmail: vi.fn(), sendMagicLinkEmail: vi.fn() }));

import { AuthSessionController } from './auth-session.controller';
import { AuthService } from './auth.service';
import { apiError } from './errors/api-error';
import { OMITTED_BY_DEFAULT } from './prisma-omit';
import { PrismaService } from './prisma.service';

const UNUSED_BY_SCREENS = Object.values(OMITTED_BY_DEFAULT).flatMap((fields) => Object.keys(fields));

/** Every key of the body as it travels over HTTP, at any depth. */
function keysOf(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];
  return Object.entries(body).flatMap(([key, value]) => [...(Array.isArray(body) ? [] : [key]), ...keysOf(value)]);
}
const wire = (body: unknown) => JSON.parse(JSON.stringify(body));

const request = { user: { userId: 'x', organizationId: 'x' } } as never;

describe('the profile returns only what the screens use', () => {
  let prisma: PrismaService;
  let controller: AuthSessionController;

  beforeEach(() => {
    db.statements.length = 0;
    prisma = new PrismaService();
    controller = new AuthSessionController(new AuthService(prisma, {} as never));
  });

  it.each([
    ['GET v1/auth/me', () => controller.me(request)],
    ['PATCH v1/auth/me/theme', () => controller.updateTheme(request, { themePreference: 'dark' })],
  ])('%s', async (_route, call) => {
    const body = wire(await call());

    // Of the caller's own records, exactly what the screens use.
    expect(body.student).toEqual({ id: 'x', classGroupId: 'x' });
    expect(body.teacher).toEqual({ id: 'x' });
    expect(body.role.permissions).toHaveLength(1);
    for (const field of [...UNUSED_BY_SCREENS, 'private']) expect(keysOf(body)).not.toContain(field);
  });

  it('a query that asks for the enrollment code still reads it', async () => {
    // The stand-in code is months old, so linking stops at its date: both values were read.
    await expect(
      new AuthService(prisma, {} as never).linkChildByCode('x', { enrollmentCode: 'x' }),
    ).rejects.toMatchObject({ response: apiError('auth.enrollmentCodeExpired') });
    const lookup = db.statements.find((sql) => sql.includes('FROM "public"."students"')) as string;
    const selected = lookup.slice(0, lookup.indexOf(' FROM '));
    expect(selected).toContain('"enrollmentCode"');
    expect(selected).toContain('"enrollmentCodeGeneratedAt"');
  });
});
