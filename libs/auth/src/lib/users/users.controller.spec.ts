import { describe, expect, it, vi } from 'vitest';

// Only a decorator type of the list query; its barrel has no tsconfig the test runner can load.
vi.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('./avatar.service', () => ({ AvatarService: class {} }));
vi.mock('./users.service', () => ({ UsersService: class {} }));

import { UsersController } from './users.controller';

function setup() {
  const users = {
    create: vi.fn(async () => ({ id: 'u-new' })),
    update: vi.fn(async () => ({ id: 'u-other' })),
  };
  const avatars = { assertValidImage: vi.fn(async () => undefined) };
  return { users, controller: new UsersController(users as never, avatars as never) };
}

const request = (role: string) => ({ user: { userId: 'u-1', role, organizationId: 'org-1' } }) as never;

describe("users endpoints never set another person's language (BR-LOC-001.6)", () => {
  it('ignores language when a SYSADMIN updates a user, and keeps the other fields', async () => {
    const { users, controller } = setup();
    const input = { id: 'u-other', firstName: 'Ana', themePreference: 'dark', language: 'en' };

    await controller.update(request('SYSADMIN'), input as never);

    expect(users.update).toHaveBeenCalledWith('u-other', {
      id: 'u-other',
      firstName: 'Ana',
      themePreference: 'dark',
    });
  });

  it('ignores language when a user is created', async () => {
    const { users, controller } = setup();
    const input = { email: 'ana@skooltrak.test', firstName: 'Ana', language: 'en' };

    await controller.create(input as never);

    expect(users.create).toHaveBeenCalledWith({ email: 'ana@skooltrak.test', firstName: 'Ana' });
  });

  it('ignores language when a user updates themself', async () => {
    const { users, controller } = setup();

    await controller.update(request('TEACHER'), { id: 'u-1', firstName: 'Ana', language: 'en' } as never);

    expect(users.update).toHaveBeenCalledWith('u-1', { id: 'u-1', firstName: 'Ana' });
  });
});
