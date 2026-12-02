import { AuthUserContext } from '@/auth';
import { buildAppLink, personName } from '@/shared';
import { Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { RegisterDeviceInput } from './push.input';
import { PUSH_SENDER, PushMessage, PushSender } from './push.types';

export interface RegisteredDevice {
  id: string;
  platform: 'IOS' | 'ANDROID';
  environment: string;
  lastSeenAt: string;
}

/**
 * MOB-002: phones registered for push, and the pushes themselves.
 *
 * Sending never blocks or fails the action that caused it (§8 reliability): callers fire and
 * forget, and every error is logged with ids only.
 */
@Injectable()
export class PushService {
  readonly #logger = new Logger('PushService');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
  ) {}

  /**
   * FR .2: register or refresh this phone for the caller. The token is unique per phone; when
   * another account signs in on the same phone, the registration moves to that account.
   */
  async register(user: AuthUserContext | undefined, input: RegisterDeviceInput): Promise<RegisteredDevice> {
    const userId = requireUserId(user);
    const data = {
      userId,
      platform: input.platform,
      appVersion: input.appVersion ?? null,
      environment: input.environment,
      locale: input.locale ?? null,
      lastSeenAt: new Date(),
    };
    const device = await this.prisma.deviceRegistration.upsert({
      where: { token: input.token },
      create: { ...data, token: input.token },
      update: data,
    });
    return {
      id: device.id,
      platform: device.platform,
      environment: device.environment,
      lastSeenAt: device.lastSeenAt.toISOString(),
    };
  }

  /** FR .2: sign-out removes this phone. Only the caller's own registration; others are untouched. */
  async unregister(user: AuthUserContext | undefined, token: string): Promise<{ removed: number }> {
    const userId = requireUserId(user);
    const { count } = await this.prisma.deviceRegistration.deleteMany({ where: { token, userId } });
    return { removed: count };
  }

  /**
   * MOB-002-S01: a member of staff wrote in a direct or school-inbox conversation, so the parent's
   * phones get an *Importante* push (BR .3) naming the school and the sender, never the text
   * (BR .4). The parent writing sends nothing: staff get no push in this release.
   * Fire and forget: never throws.
   */
  async directMessageSent(conversationId: string, senderId: string): Promise<void> {
    try {
      const conversation = await this.prisma.directConversation.findUnique({
        where: { id: conversationId },
        select: {
          id: true,
          kind: true,
          organizationId: true,
          parentUserId: true,
          organization: { select: { name: true } },
          school: { select: { name: true } },
          student: { select: { school: { select: { name: true } } } },
        },
      });
      if (!conversation || conversation.parentUserId === senderId) return;

      const sender = await this.prisma.user.findUnique({
        where: { id: senderId },
        select: { name: true, firstName: true, lastName: true },
      });
      const schoolName =
        conversation.school?.name ?? conversation.student?.school?.name ?? conversation.organization.name;
      // COM-004 BR .14: in a school inbox conversation the parent never learns who answered.
      const from = conversation.kind === 'SCHOOL_INBOX' || !sender ? 'la escuela' : personName(sender);

      await this.sendToUser(conversation.parentUserId, {
        title: schoolName,
        body: `Nuevo mensaje de ${from}`,
        urgency: 'IMPORTANT',
        // Ids only (BR .4). `deepLink` is the shared web link with `?org=` (MOB-004 FR .2, .3): the
        // app resolves it like any other link, and it works on the web too.
        data: {
          type: 'direct',
          entityId: conversation.id,
          organizationId: conversation.organizationId,
          deepLink: buildAppLink(`/communication/direct/${conversation.id}`, {
            organizationId: conversation.organizationId,
          }),
        },
      });
    } catch (error) {
      this.#logger.error(`push for conversation ${conversationId} failed: ${(error as Error).message}`);
    }
  }

  /**
   * Sends one push to every phone of a guardian. Only `PARENT` users receive push in this release
   * (MOB-002 §2). Dead tokens are removed (BR .9). Logs ids and outcomes only.
   */
  async sendToUser(userId: string, message: PushMessage): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: { select: { name: true } }, devices: { select: { token: true } } },
    });
    if (user?.role?.name !== 'PARENT' || !user.devices.length) return;

    const results = await this.sender.send(
      user.devices.map((d) => d.token),
      message,
    );
    const invalid = results.filter((r) => r.outcome === 'invalid').map((r) => r.token);
    if (invalid.length) {
      await this.prisma.deviceRegistration.deleteMany({ where: { token: { in: invalid } } });
    }
    const sent = results.filter((r) => r.outcome === 'sent').length;
    const failed = results.length - sent - invalid.length;
    this.#logger.log(
      `push ${message.data['type'] ?? '?'} → user ${userId}: ${sent} sent, ${invalid.length} removed, ${failed} failed (${this.sender.name})`,
    );
  }
}

function requireUserId(user: AuthUserContext | undefined): string {
  if (!user?.userId) throw new UnauthorizedException('No autenticado');
  return user.userId;
}
