import { AuthUserContext } from '@/auth';
import { requestLanguage } from '@/auth/errors';
import { notificationText } from '@/shared/notification-texts';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationList } from './entities/notification.entity';

const MAX_TAKE = 50;

/** The caller's own in-app notifications (ASM-001-S08). Nobody reads or changes another user's. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    user: AuthUserContext | undefined,
    query: { unread?: boolean; type?: string; take?: number },
    acceptLanguage?: string,
  ): Promise<NotificationList> {
    const recipientId = requireUser(user);
    const take = Math.min(Math.max(query.take ?? MAX_TAKE, 1), MAX_TAKE);
    const [rows, unread, language] = await Promise.all([
      this.prisma.notification.findMany({
        where: { recipientId, ...(query.unread ? { read: false } : {}), ...(query.type ? { type: query.type } : {}) },
        orderBy: { createdAt: 'desc' },
        take,
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          params: true,
          read: true,
          relatedId: true,
          createdAt: true,
          link: true,
          // BR-MOB-003.13: two are enough to know whether the organization has only one school.
          organization: { select: { id: true, name: true, schools: { select: { name: true }, take: 2 } } },
          student: { select: { id: true, firstName: true, fatherName: true, school: { select: { name: true } } } },
        },
      }),
      this.prisma.notification.count({ where: { recipientId, read: false } }),
      requestLanguage({ headers: { 'accept-language': acceptLanguage }, user }, () => this.prisma),
    ]);
    return {
      // BR-LOC-001.9: written now, in the reader's language. `params` stays on the server.
      notifications: rows.map(({ organization, student, params, ...n }) => ({
        ...n,
        ...notificationText({ ...n, params }, language),
        createdAt: n.createdAt.toISOString(),
        // BR-MOB-003.6, .13: the child's school; else the organization's only school; else the organization.
        school: organization ? { organizationId: organization.id, name: schoolName(organization, student) } : null,
        student: student ? { id: student.id, name: `${student.firstName} ${student.fatherName}`.trim() } : null,
      })),
      unread,
    };
  }

  /** Marks one of the caller's notifications read; someone else's id changes nothing. */
  async markRead(user: AuthUserContext | undefined, id: string): Promise<{ updated: number }> {
    const recipientId = requireUser(user);
    const { count } = await this.prisma.notification.updateMany({ where: { id, recipientId }, data: { read: true } });
    return { updated: count };
  }

  async markAllRead(user: AuthUserContext | undefined): Promise<{ updated: number }> {
    const recipientId = requireUser(user);
    const { count } = await this.prisma.notification.updateMany({ where: { recipientId, read: false }, data: { read: true } });
    return { updated: count };
  }
}

function requireUser(user: AuthUserContext | undefined): string {
  if (!user?.userId) throw new ForbiddenException('Not authenticated');
  return user.userId;
}

/** BR-MOB-003.13: never the organization's internal name when it runs a single school. */
function schoolName(
  organization: { name: string; schools?: { name: string }[] },
  student: { school: { name: string } | null } | null,
): string {
  if (student?.school?.name) return student.school.name;
  const schools = organization.schools ?? [];
  return schools.length === 1 ? schools[0].name : organization.name;
}
