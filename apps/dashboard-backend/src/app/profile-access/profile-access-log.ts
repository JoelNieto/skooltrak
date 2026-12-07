import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

/**
 * The sensitive-read log (PPL-001 FR .6, BR .4): who read a student's full health record, a
 * guardian's contact details, or a teacher's private details. Append-only: rows are only created.
 */
export type ProfileSubject = 'STUDENT' | 'TEACHER';

/** Student section names as stored in `ProfileAccessLog.section`. */
export const STUDENT_LOG_SECTIONS = ['health', 'guardianContact'] as const;

type LogDb = Pick<PrismaService, 'profileAccessLog'>;

/**
 * Appends one row per section read in a single `createMany`. A failure is logged and swallowed: the
 * read it describes must still go through.
 */
export async function recordProfileReads(
  db: LogDb,
  logger: Logger,
  read: { organizationId: string; subjectType: ProfileSubject; subjectId: string; actorId: string; sections: string[] },
): Promise<void> {
  if (!read.sections.length) return;
  try {
    await db.profileAccessLog.createMany({
      data: read.sections.map((section) => ({
        organizationId: read.organizationId,
        subjectType: read.subjectType,
        subjectId: read.subjectId,
        section,
        actorId: read.actorId,
      })),
    });
  } catch (error) {
    logger.error(`Could not record the ${read.subjectType} profile read of ${read.subjectId}`, error);
  }
}

/** One page of a subject's log, newest first, with the reader's name. */
export async function listProfileReads(
  db: Pick<PrismaService, 'profileAccessLog' | '$transaction'>,
  where: { organizationId: string; subjectType: ProfileSubject; subjectId: string },
  query: FetchDataQueryDto,
) {
  const { skip, pageSize, page } = query;
  const [data, total] = await db.$transaction([
    db.profileAccessLog.findMany({
      where,
      select: { id: true, section: true, createdAt: true, actor: { select: { id: true, name: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
    }),
    db.profileAccessLog.count({ where }),
  ]);
  return new PaginatedResponseDto(data, total, page, pageSize);
}
