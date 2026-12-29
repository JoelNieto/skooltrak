import { notificationContent } from '@/shared/notification-texts';
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { subDays } from 'date-fns';
import { errorSummary } from '../error-summary';
import { PrismaService } from '../prisma.service';

const UNPUBLISHED_GRADES_DAYS_THRESHOLD = 2;

/**
 * Sends reminder notifications to teachers who have unpublished grades
 * older than the threshold (default 2 days).
 */
@Injectable()
export class UnpublishedGradesReminderService {
  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 8 * * *') // Every day at 8:00 AM
  async runReminderJob() {
    const threshold = subDays(new Date(), UNPUBLISHED_GRADES_DAYS_THRESHOLD);

    const unpublishedGrades = await this.prisma.grade.findMany({
      where: {
        published: false,
        updatedAt: { lt: threshold },
      },
      include: {
        course: {
          include: {
            teacher: { include: { user: true } },
          },
        },
      },
    });

    if (unpublishedGrades.length === 0) return;

    const byTeacher = new Map<
      string,
      { teacherUserId: string; courses: Map<string, number> }
    >();

    for (const grade of unpublishedGrades) {
      const teacher = grade.course.teacher;
      if (!teacher?.userId) continue;

      const entry = byTeacher.get(teacher.id);
      if (!entry) {
        byTeacher.set(teacher.id, {
          teacherUserId: teacher.userId,
          courses: new Map([[grade.course.name, 1]]),
        });
      } else {
        const count = entry.courses.get(grade.course.name) ?? 0;
        entry.courses.set(grade.course.name, count + 1);
      }
    }

    let sent = 0;
    for (const { teacherUserId, courses } of byTeacher.values()) {
      try {
        await this.prisma.notification.create({
          data: {
            recipientId: teacherUserId,
            ...notificationContent('UNPUBLISHED_GRADES_REMINDER', {
              courses: [...courses].map(([name, count]) => ({ name, count })),
            }),
          },
        });
        sent++;
      } catch (error) {
        // One teacher's failure doesn't stop the others; a Prisma error would echo the values.
        console.error(`[UnpublishedGradesReminder] reminder failed for user ${teacherUserId}: ${errorSummary(error)}`);
      }
    }

    console.log(
      `[UnpublishedGradesReminder] Sent ${sent} reminder(s) for ${unpublishedGrades.length} unpublished grade(s)`,
    );
  }
}
