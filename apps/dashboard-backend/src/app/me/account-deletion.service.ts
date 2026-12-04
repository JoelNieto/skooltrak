import { AuthUserContext, sendEmail } from '@/auth';
import { AccountDeletionRequestView } from '@/shared';
import { ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma.service';

/** BR-MOB-001.7: how long a request waits before the account is deleted. */
export const DELETION_WAIT_DAYS = 30;
export const ONLY_GUARDIANS = 'Solo las cuentas de acudiente pueden eliminarse desde la app.';
export const NO_PENDING_REQUEST = 'No tienes una solicitud de eliminación pendiente.';
/** BR .10: what a deleted account is called wherever its messages remain. */
export const DELETED_USER_NAME = 'Usuario eliminado';

const DAY = 86_400_000;
const longDate = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Panama' });
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/**
 * MOB-001-S04: a guardian's account deletion (FR-MOB-001.11, BR .7–.10). Requesting records it, due
 * in 30 days, ends the caller's app sessions, emails them and notifies platform admins; signing in
 * again lets them cancel it; an hourly job deletes the accounts whose requests are due.
 */
@Injectable()
export class AccountDeletionService {
  readonly #log = new Logger(AccountDeletionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** The caller's pending request, or null. Self only (BR .9). */
  async pending(user: AuthUserContext | undefined): Promise<AccountDeletionRequestView | null> {
    const me = requireUser(user);
    const request = await this.prisma.accountDeletionRequest.findFirst({
      where: { userId: me.userId, status: 'PENDING' },
      orderBy: { requestedAt: 'desc' },
    });
    return request ? view(request) : null;
  }

  /**
   * BR .7–.9: guardians only; a second request returns the pending one. Either way the caller's
   * sessions end and their push devices are forgotten, on every device.
   */
  async request(user: AuthUserContext | undefined, now = new Date()): Promise<AccountDeletionRequestView> {
    const me = requireUser(user);
    if (me.role !== 'PARENT') throw new ForbiddenException(ONLY_GUARDIANS);

    const existing = await this.prisma.accountDeletionRequest.findFirst({ where: { userId: me.userId, status: 'PENDING' } });
    const request =
      existing ??
      (await this.prisma.accountDeletionRequest.create({
        data: { userId: me.userId, requestedAt: now, dueAt: new Date(now.getTime() + DELETION_WAIT_DAYS * DAY) },
      }));
    // Signed out everywhere (BR .9): no session, and no phone keeps getting notifications.
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId: me.userId } }),
      this.prisma.deviceRegistration.deleteMany({ where: { userId: me.userId } }),
    ]);

    if (!existing) {
      const account = await this.prisma.user.findUnique({
        where: { id: me.userId },
        select: { email: true, firstName: true, lastName: true },
      });
      if (account) {
        await this.#notifyAdmins(`${account.firstName} ${account.lastName}`.trim(), account.email, request.dueAt, request.id);
        void this.#email(account.email, 'Recibimos tu solicitud para eliminar tu cuenta', requestedHtml(account.firstName, request.dueAt));
      }
    }
    return view(request);
  }

  /** *Conservar mi cuenta* (BR .9): cancels the caller's own pending request. */
  async cancel(user: AuthUserContext | undefined, now = new Date()): Promise<void> {
    const me = requireUser(user);
    const { count } = await this.prisma.accountDeletionRequest.updateMany({
      where: { userId: me.userId, status: 'PENDING' },
      data: { status: 'CANCELLED', resolvedAt: now },
    });
    if (!count) throw new NotFoundException(NO_PENDING_REQUEST);
  }

  /** BR .10: deletes the accounts whose requests are due. Hourly; a few at a time. */
  @Cron(CronExpression.EVERY_HOUR)
  async runDue(now = new Date()): Promise<number> {
    const due = await this.prisma.accountDeletionRequest.findMany({
      where: { status: 'PENDING', dueAt: { lte: now } },
      orderBy: { dueAt: 'asc' },
      take: 50,
    });
    let done = 0;
    for (const request of due) {
      try {
        await this.deleteAccount(request.id, request.userId, now);
        done++;
      } catch (error) {
        // Stays PENDING: the next run tries again. Never log personal data.
        this.#log.error(`Account deletion ${request.id} failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      }
    }
    return done;
  }

  /**
   * BR .10: the login, sessions, devices, notifications and memberships go; the account row stays,
   * scrubbed and blocked, so the guardian's messages remain under "Usuario eliminado". The school's
   * guardian records stay, detached from the account.
   */
  async deleteAccount(requestId: string, userId: string, now = new Date()): Promise<void> {
    const account = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, firstName: true } });
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId } }),
      this.prisma.account.deleteMany({ where: { userId } }),
      this.prisma.authToken.deleteMany({ where: { userId } }),
      this.prisma.deviceRegistration.deleteMany({ where: { userId } }),
      this.prisma.notification.deleteMany({ where: { recipientId: userId } }),
      this.prisma.member.deleteMany({ where: { userId } }),
      this.prisma.storeCartItem.deleteMany({ where: { userId } }),
      this.prisma.parent.updateMany({ where: { userId }, data: { userId: null } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId}@deleted.invalid`,
          name: DELETED_USER_NAME,
          firstName: 'Usuario',
          lastName: 'eliminado',
          // Unusable: never a hash any password matches.
          password: `!deleted:${randomBytes(24).toString('hex')}`,
          image: null,
          color: null,
          emailVerified: false,
          roleId: null,
          organizationId: null,
          onboardingStep: null,
          themePreference: null,
          lastLogin: null,
          banned: true,
          banReason: 'ACCOUNT_DELETED',
          banExpires: null,
          isBlocked: true,
        },
      }),
      this.prisma.accountDeletionRequest.update({ where: { id: requestId }, data: { status: 'DONE', resolvedAt: now } }),
    ]);
    if (account) void this.#email(account.email, 'Tu cuenta de Skooltrak fue eliminada', deletedHtml(account.firstName));
  }

  /** BR .7: every platform admin hears of a new request. */
  async #notifyAdmins(name: string, email: string, dueAt: Date, requestId: string): Promise<void> {
    const admins = await this.prisma.user.findMany({ where: { role: { name: 'SYSADMIN' }, banned: false }, select: { id: true } });
    if (!admins.length) return;
    await this.prisma.notification.createMany({
      data: admins.map((a) => ({
        recipientId: a.id,
        type: 'ACCOUNT_DELETION_REQUEST',
        title: 'Solicitud de eliminación de cuenta',
        message: `${name} (${email}) pidió eliminar su cuenta. Se eliminará el ${longDate.format(dueAt)}.`,
        relatedId: requestId,
      })),
    });
  }

  async #email(to: string, subject: string, html: string): Promise<void> {
    try {
      await sendEmail({ to, subject, html });
    } catch {
      // Logged by `sendEmail` without personal data; the request stands either way.
    }
  }
}

function requireUser(user: AuthUserContext | undefined): AuthUserContext {
  if (!user?.userId) throw new UnauthorizedException('No autenticado');
  return user;
}

function view(r: { requestedAt: Date; dueAt: Date }): AccountDeletionRequestView {
  return { requestedAt: r.requestedAt.toISOString(), dueAt: r.dueAt.toISOString() };
}

function requestedHtml(firstName: string, dueAt: Date): string {
  return `<p>Hola, ${escape(firstName)}:</p>
<p>Recibimos tu solicitud para eliminar tu cuenta de Skooltrak. Cerramos tu sesión en la app.</p>
<p>Tu cuenta se eliminará el <strong>${longDate.format(dueAt)}</strong>. Ese día borraremos tu acceso y tus datos personales; tus mensajes quedarán en el historial del colegio como «${DELETED_USER_NAME}». Los registros que el colegio tiene sobre tus hijos no cambian.</p>
<p>¿Cambiaste de opinión? Inicia sesión en la app antes de esa fecha y elige «Conservar mi cuenta».</p>`;
}

function deletedHtml(firstName: string): string {
  return `<p>Hola, ${escape(firstName)}:</p>
<p>Eliminamos tu cuenta de Skooltrak, como pediste. Ya no puedes iniciar sesión con ella.</p>
<p>Los registros que el colegio tiene sobre tus hijos no cambian. Si necesitas una cuenta de nuevo, pídesela al colegio.</p>`;
}
