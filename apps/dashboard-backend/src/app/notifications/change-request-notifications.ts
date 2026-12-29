import { notificationContent } from '@/shared/notification-texts';
import { PrismaService } from '../prisma.service';
import { ChangeSection, reviewerPermission } from '../change-requests/change-request-sections';
import { notificationLink } from './parent-notifications';

/** The reviewers' side of PPL-002 FR .13: a change request arrived. */
export const CHANGE_REQUEST_RECEIVED = 'CHANGE_REQUEST_RECEIVED';

type Db = Pick<PrismaService, 'notification' | 'user' | 'studentChangeRequest'>;

const ADMIN_ROLE_NAMES = ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'];
const FIXED_ROLE_NAMES = ['TEACHER', 'STUDENT', 'PARENT'];

/**
 * Tells the people who can review a request that it arrived: the organization's admins and, for emergency
 * contacts and health, the staff in a custom role holding `MANAGE_STUDENTS` / `VIEW_STUDENT_HEALTH`.
 * One notification per reviewer and request; the guardian never receives one.
 */
export async function notifyChangeRequestReceived(db: Db, requestId: string): Promise<number> {
  const request = await db.studentChangeRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      section: true,
      status: true,
      organizationId: true,
      studentId: true,
      student: { select: { firstName: true, fatherName: true } },
      parent: { select: { firstName: true, fatherName: true, userId: true } },
    },
  });
  if (!request || request.status !== 'OPEN') return 0;
  const permission = reviewerPermission(request.section);
  const reviewers = await db.user.findMany({
    where: {
      organizationId: request.organizationId,
      ...(request.parent.userId ? { id: { not: request.parent.userId } } : {}),
      OR: [
        { role: { name: { in: ADMIN_ROLE_NAMES } } },
        ...(permission ? [{ role: { name: { notIn: [...ADMIN_ROLE_NAMES, ...FIXED_ROLE_NAMES] }, permissions: { some: { descriptiveId: permission } } } }] : []),
      ],
    },
    select: { id: true },
  });
  const child = `${request.student.firstName} ${request.student.fatherName}`.trim();
  const guardian = `${request.parent.firstName} ${request.parent.fatherName}`.trim();
  for (const reviewer of reviewers) {
    await db.notification.create({
      data: {
        recipientId: reviewer.id,
        ...notificationContent(CHANGE_REQUEST_RECEIVED, { guardian, child, section: request.section as ChangeSection }),
        relatedId: request.id,
        organizationId: request.organizationId,
        link: notificationLink('/change-requests', request.organizationId),
      },
    });
  }
  return reviewers.length;
}
