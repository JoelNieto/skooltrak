import { UnauthorizedException } from '@nestjs/common';
import { PushService } from './push.service';
import { PushMessage, PushResult, PushSender } from './push.types';

jest.mock('@/auth', () => ({}));

class FakeSender implements PushSender {
  readonly name = 'fake';
  readonly sent: { tokens: string[]; message: PushMessage }[] = [];
  invalid = new Set<string>();
  async send(tokens: string[], message: PushMessage): Promise<PushResult[]> {
    this.sent.push({ tokens, message });
    return tokens.map((token) => ({ token, outcome: this.invalid.has(token) ? 'invalid' : 'sent' }));
  }
}

const parentUser = { userId: 'parent-1', organizationId: 'org-1', role: 'PARENT' };

function setup(overrides: { role?: string; devices?: string[]; conversation?: Record<string, unknown> | null } = {}) {
  const prisma = {
    deviceRegistration: {
      upsert: jest.fn(async ({ create }) => ({ id: 'd1', ...create })),
      deleteMany: jest.fn(async () => ({ count: 1 })),
    },
    directConversation: {
      findUnique: jest.fn(async () =>
        overrides.conversation === undefined
          ? {
              id: 'conv-1',
              kind: 'TEACHER',
              organizationId: 'org-1',
              parentUserId: 'parent-1',
              organization: { name: 'Organización E2E' },
              school: null,
              student: { school: { name: 'Colegio E2E' } },
            }
          : overrides.conversation,
      ),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id === 'teacher-1'
          ? { name: null, firstName: 'Tomás', lastName: 'Docente' }
          : {
              role: { name: overrides.role ?? 'PARENT' },
              devices: (overrides.devices ?? ['tok-a', 'tok-b']).map((token) => ({ token })),
            },
      ),
    },
  };
  const sender = new FakeSender();
  return { service: new PushService(prisma as never, sender), prisma, sender };
}

describe('PushService — devices (FR-MOB-002.2)', () => {
  it('registers this phone for the caller, moving a token another account used', async () => {
    const { service, prisma } = setup();
    await service.register(parentUser as never, { token: 'tok-a', platform: 'ANDROID', environment: 'production' });
    expect(prisma.deviceRegistration.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { token: 'tok-a' },
        update: expect.objectContaining({ userId: 'parent-1', platform: 'ANDROID' }),
      }),
    );
  });

  it('removes only the caller’s own registration', async () => {
    const { service, prisma } = setup();
    await service.unregister(parentUser as never, 'tok-a');
    expect(prisma.deviceRegistration.deleteMany).toHaveBeenCalledWith({ where: { token: 'tok-a', userId: 'parent-1' } });
  });

  it('refuses anonymous callers', async () => {
    const { service } = setup();
    await expect(service.unregister(undefined, 'tok-a')).rejects.toThrow(UnauthorizedException);
  });
});

describe('PushService — direct messages (MOB-002-S01)', () => {
  it('@FR-MOB-002.4 pushes an Importante notice to every phone of the parent, without the text (BR .4)', async () => {
    const { service, sender } = setup();
    await service.directMessageSent('conv-1', 'teacher-1');
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0].tokens).toEqual(['tok-a', 'tok-b']);
    expect(sender.sent[0].message).toEqual({
      title: 'Colegio E2E',
      body: 'Nuevo mensaje de Tomás Docente',
      urgency: 'IMPORTANT',
      data: {
        type: 'direct',
        entityId: 'conv-1',
        organizationId: 'org-1',
        // MOB-004 FR .2: the shared link, with the organization.
        deepLink: expect.stringMatching(/^https?:\/\/[^/]+\/communication\/direct\/conv-1\?org=org-1$/),
      },
    });
  });

  it('names the school, never the person, for a school inbox answer (COM-004 BR .14)', async () => {
    const { service, sender } = setup({
      conversation: {
        id: 'conv-2',
        kind: 'SCHOOL_INBOX',
        organizationId: 'org-1',
        parentUserId: 'parent-1',
        organization: { name: 'Organización E2E' },
        school: { name: 'Colegio E2E' },
        student: null,
      },
    });
    await service.directMessageSent('conv-2', 'teacher-1');
    expect(sender.sent[0].message.body).toBe('Nuevo mensaje de la escuela');
  });

  it('sends nothing when the parent is the one writing', async () => {
    const { service, sender } = setup();
    await service.directMessageSent('conv-1', 'parent-1');
    expect(sender.sent).toEqual([]);
  });

  it('sends nothing to users who are not guardians (staff get no push in this release)', async () => {
    const { service, sender } = setup({ role: 'TEACHER' });
    await service.directMessageSent('conv-1', 'teacher-1');
    expect(sender.sent).toEqual([]);
  });

  it('@BR-MOB-002.9 removes tokens the provider reports as dead', async () => {
    const { service, sender, prisma } = setup();
    sender.invalid.add('tok-b');
    await service.directMessageSent('conv-1', 'teacher-1');
    expect(prisma.deviceRegistration.deleteMany).toHaveBeenCalledWith({ where: { token: { in: ['tok-b'] } } });
  });

  it('never throws, so the message is sent even when the push fails (§8 reliability)', async () => {
    const { service, prisma } = setup();
    prisma.directConversation.findUnique.mockRejectedValueOnce(new Error('db down'));
    await expect(service.directMessageSent('conv-1', 'teacher-1')).resolves.toBeUndefined();
  });
});
