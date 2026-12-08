import { Logger } from '@nestjs/common';
import { vi } from 'vitest';

vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('../resend.service', () => ({ sendUserInvitation: vi.fn() }));
vi.mock('bcrypt', () => ({ hashSync: () => 'hash' }));

import { sendUserInvitation } from '../resend.service';
import { UsersService } from './users.service';

/** The invitation log lines name the user by id and give the error's code or message, never the email or the error object. */
describe('UsersService.create invitation logs', () => {
  const EMAIL = 'luis.ruiz@example.com';
  const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

  function service() {
    const prisma = {
      role: { findUnique: vi.fn(async () => ({ name: 'TEACHER' })) },
      user: { create: vi.fn(async () => ({ id: 'U1', email: EMAIL, firstName: 'Luis', lastName: 'Ruiz' })) },
      account: { create: vi.fn() },
      organization: { findUnique: vi.fn(async () => ({ name: 'Colegio' })) },
    };
    return new UsersService(prisma as never);
  }
  const input = { email: EMAIL, password: 'x', roleId: 'R1', organizationId: 'org-1' } as never;
  const logged = () => [...log.mock.calls, ...error.mock.calls].map((call) => JSON.stringify(call)).join('\n');

  beforeEach(() => {
    log.mockClear();
    error.mockClear();
  });

  it('names the user when the invitation is sent', async () => {
    vi.mocked(sendUserInvitation).mockResolvedValueOnce(undefined as never);
    await service().create(input);
    expect(log).toHaveBeenCalledWith('Welcome invitation sent to user U1');
    expect(logged()).not.toContain(EMAIL);
  });

  it('names the user and logs only the error code when the invitation fails', async () => {
    vi.mocked(sendUserInvitation).mockRejectedValueOnce(Object.assign(new Error(`rejected ${EMAIL}`), { code: 'EENVELOPE' }));
    await service().create(input);
    expect(error).toHaveBeenCalledWith('Failed to send welcome invitation to user U1: EENVELOPE');
    expect(error.mock.calls[0]).toHaveLength(1);
    expect(logged()).not.toContain(EMAIL);
  });
});
