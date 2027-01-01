import type { AuthenticatedRequest } from '@/auth';
import { apiError } from '@/auth/errors';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Scope,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { AssignmentAccessService } from '../assignments/assignment-access.service';
import { ACTIVE_ENROLLMENT, enrolledIn } from '../courses/course-roster';
import { isIssuedKey, TIMESTAMPED_NAME, timestampedKey } from '../issued-upload-key';
import { PrismaService } from '../prisma.service';
import {
  CreateAssignmentSubmissionInput,
  CreateSubmissionUploadInput,
} from './dto/create-submission.input';

type AuthUserContext = {
  userId: string;
  organizationId?: string | null;
  role?: string;
};

const ADMIN_ROLES = ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'];

/** What the screens show of a submission: never its storage key, nor whole related rows. */
const SUBMISSION_SELECT = {
  id: true,
  submittedAt: true,
  reviewedAt: true,
  file: { select: { id: true, name: true, mimeType: true, size: true } },
} satisfies Prisma.AssignmentSubmissionSelect;

/** What a reviewer's list shows of a student. */
const STUDENT_SELECT = {
  id: true,
  firstName: true,
  fatherName: true,
  motherName: true,
} satisfies Prisma.StudentSelect;

@Injectable({ scope: Scope.REQUEST })
export class AssignmentSubmissionsService {
  private readonly logger = new Logger(AssignmentSubmissionsService.name);

  private storageClient?: { client: S3Client; bucket: string };

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(REQUEST) private readonly request: Request,
    private readonly access: AssignmentAccessService
  ) {}

  /**
   * The R2 client, built on first use: listing and reviewing submissions never touch storage, so a
   * missing R2 configuration must only fail the upload/download calls, not the whole service.
   */
  private get storage() {
    if (!this.storageClient) {
      const endpoint = this.getRequiredConfig('CLOUDFLARE_R2_ENDPOINT');
      const accessKeyId = this.getRequiredConfig('CLOUDFLARE_R2_ACCESS_KEY_ID');
      const secretAccessKey = this.getRequiredConfig('CLOUDFLARE_R2_SECRET_ACCESS_KEY');
      const bucket = this.getRequiredConfig('CLOUDFLARE_R2_BUCKET');
      this.storageClient = {
        bucket,
        client: new S3Client({
          region: 'auto',
          endpoint,
          credentials: { accessKeyId, secretAccessKey },
          forcePathStyle: true,
        }),
      };
    }
    return this.storageClient;
  }

  async createUploadUrl(input: CreateSubmissionUploadInput) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const student = await this.prisma.student.findFirst({
      where: { userId, organizationId },
      select: { id: true },
    });

    if (!student) {
      throw new ForbiddenException(apiError('work.handInStudentsOnly'));
    }

    const assignment = await this.prisma.assignment.findFirst({
      where: {
        id: input.assignmentId,
        course: { organizationId },
        requireSubmission: true,
      },
      include: { course: { select: { enrollments: { where: { ...ACTIVE_ENROLLMENT, studentId: student.id }, select: { id: true } } } } },
    });

    if (!assignment) {
      throw new NotFoundException(apiError('work.notHandedInOnline'));
    }

    if (assignment.course.enrollments.length === 0) {
      throw new ForbiddenException(apiError('work.notEnrolled'));
    }

    const storageKey = this.buildStorageKey(input.assignmentId, student.id, input.fileName);
    const command = new PutObjectCommand({
      Bucket: this.storage.bucket,
      Key: storageKey,
      ContentType: input.mimeType,
    });
    const uploadUrl = await getSignedUrl(this.storage.client, command, {
      expiresIn: 15 * 60,
    });

    return { uploadUrl, storageKey };
  }

  async createSubmission(input: CreateAssignmentSubmissionInput) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const student = await this.prisma.student.findFirst({
      where: { userId, organizationId },
      select: { id: true },
    });

    if (!student) {
      throw new ForbiddenException(apiError('work.handInStudentsOnly'));
    }

    const assignment = await this.prisma.assignment.findFirst({
      where: {
        id: input.assignmentId,
        course: { organizationId },
        requireSubmission: true,
      },
      include: { course: { select: { enrollments: { where: { ...ACTIVE_ENROLLMENT, studentId: student.id }, select: { id: true } } } } },
    });

    if (!assignment) {
      throw new NotFoundException(apiError('work.notHandedInOnline'));
    }

    if (assignment.course.enrollments.length === 0) {
      throw new ForbiddenException(apiError('work.notEnrolled'));
    }

    const prefix = this.storageKeyPrefix(input.assignmentId, student.id);
    if (!isIssuedKey(prefix, TIMESTAMPED_NAME, input.storageKey)) {
      throw new BadRequestException(apiError('common.fileKeyInvalid'));
    }

    // Check if student already has a submission, if so, delete it first
    const existingSubmission = await this.prisma.assignmentSubmission.findUnique({
      where: {
        assignmentId_studentId: {
          assignmentId: input.assignmentId,
          studentId: student.id,
        },
      },
      include: { file: true },
    });

    // Use a transaction to create file and submission atomically
    return this.prisma.$transaction(async (tx) => {
      // Delete existing submission and file if exists
      if (existingSubmission) {
        await tx.assignmentSubmission.delete({
          where: { id: existingSubmission.id },
        });
        await tx.file.delete({
          where: { id: existingSubmission.fileId },
        });
      }

      // Create the file record
      const file = await tx.file.create({
        data: {
          name: input.fileName,
          mimeType: input.mimeType,
          size: input.fileSize,
          storageKey: input.storageKey,
          ownerId: userId,
          organizationId,
        },
      });

      // Create the submission
      const submission = await tx.assignmentSubmission.create({
        data: {
          assignmentId: input.assignmentId,
          studentId: student.id,
          fileId: file.id,
        },
        select: SUBMISSION_SELECT,
      });

      return submission;
    });
  }

  async getMySubmission(assignmentId: string) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const student = await this.prisma.student.findFirst({
      where: { userId, organizationId },
      select: { id: true },
    });

    if (!student) {
      return null;
    }

    return this.prisma.assignmentSubmission.findUnique({
      where: {
        assignmentId_studentId: {
          assignmentId,
          studentId: student.id,
        },
      },
      select: SUBMISSION_SELECT,
    });
  }

  async getSubmissionsByAssignment(assignmentId: string) {
    await this.reviewableAssignment(assignmentId);

    return this.prisma.assignmentSubmission.findMany({
      where: { assignmentId },
      select: { ...SUBMISSION_SELECT, student: { select: STUDENT_SELECT } },
    });
  }

  async getStudentsForAssignment(assignmentId: string) {
    const assignment = await this.reviewableAssignment(assignmentId);

    // Get students for the course
    const students = await this.prisma.student.findMany({
      where: enrolledIn(assignment.courseId),
      select: STUDENT_SELECT,
      orderBy: [{ fatherName: 'asc' }, { firstName: 'asc' }],
    });

    // Get submissions for this assignment
    const submissions = await this.prisma.assignmentSubmission.findMany({
      where: { assignmentId },
      select: { ...SUBMISSION_SELECT, studentId: true },
    });

    // Map submissions to students
    const submissionsByStudent = new Map(
      submissions.map(({ studentId, ...submission }) => [studentId, submission])
    );

    // Combine students with their submissions
    return students.map((student) => {
      const submission = submissionsByStudent.get(student.id);
      return { ...student, assignmentSubmissions: submission ? [submission] : [] };
    });
  }

  async deleteSubmission(submissionId: string) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const student = await this.prisma.student.findFirst({
      where: { userId, organizationId },
      select: { id: true },
    });

    if (!student) {
      throw new ForbiddenException(apiError('work.deleteStudentsOnly'));
    }

    const submission = await this.prisma.assignmentSubmission.findFirst({
      where: {
        id: submissionId,
        studentId: student.id,
      },
      include: { file: true },
    });

    if (!submission) {
      throw new NotFoundException(apiError('family.submissionNotFound'));
    }

    // Delete submission and file
    await this.prisma.$transaction(async (tx) => {
      await tx.assignmentSubmission.delete({
        where: { id: submissionId },
      });
      await tx.file.delete({
        where: { id: submission.fileId },
      });
    });

    return true;
  }

  async createDownloadUrl(fileId: string) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const file = await this.prisma.file.findFirst({
      where: { id: fileId, organizationId },
      select: {
        name: true,
        storageKey: true,
        ownerId: true,
        assignmentSubmissions: { select: { assignment: { select: { courseId: true } } } },
      },
    });

    if (!file) {
      throw new NotFoundException(apiError('work.fileNotFound'));
    }

    // The owner, or whoever reviews the course the file was handed in to.
    if (file.ownerId !== userId) {
      const [submission] = file.assignmentSubmissions;
      if (!submission) {
        throw new ForbiddenException(apiError('work.fileDenied'));
      }
      await this.assertReviews(submission.assignment.courseId, 'work.fileDenied');
    }

    const safeFileName = file.name.replace(/"/g, '');
    const command = new GetObjectCommand({
      Bucket: this.storage.bucket,
      Key: file.storageKey,
      ResponseContentDisposition: `attachment; filename="${safeFileName}"`,
    });
    const downloadUrl = await getSignedUrl(this.storage.client, command, {
      expiresIn: 15 * 60,
    });

    return { downloadUrl };
  }

  /**
   * BR-HOM-001.17: the teacher of the assignment's course (or an org admin) marks a submission
   * reviewed, or clears it. Null `reviewedAt` = "por revisar" on the teacher home.
   */
  async setReviewed(submissionId: string, reviewed: boolean) {
    const { userId, organizationId, role } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const submission = await this.prisma.assignmentSubmission.findFirst({
      where: { id: submissionId, assignment: { course: { organizationId } } },
      select: { id: true, assignment: { select: { course: { select: { teacher: { select: { userId: true } } } } } } },
    });
    if (!submission) {
      throw new NotFoundException(apiError('family.submissionNotFound'));
    }

    const isAdmin = ADMIN_ROLES.includes((role ?? '').toUpperCase());
    if (!isAdmin && submission.assignment.course.teacher?.userId !== userId) {
      throw new ForbiddenException(apiError('work.reviewTeacherOnly'));
    }

    return this.prisma.assignmentSubmission.update({
      where: { id: submission.id },
      data: { reviewedAt: reviewed ? new Date() : null },
      select: { id: true, reviewedAt: true },
    });
  }

  /** The assignment of the caller's organization (404), if they review its course's work (403). */
  private async reviewableAssignment(assignmentId: string) {
    const { organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const assignment = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, course: { organizationId } },
      select: { courseId: true },
    });

    if (!assignment) {
      throw new NotFoundException(apiError('work.assignmentNotFound'));
    }

    await this.assertReviews(assignment.courseId, 'work.submissionsStaffOnly');
    return assignment;
  }

  /** A course's work is reviewed by those who may manage it: its teacher and the organization's admins. */
  private async assertReviews(courseId: string, denied: 'work.submissionsStaffOnly' | 'work.fileDenied') {
    try {
      await this.access.assertCanWrite((this.request as AuthenticatedRequest).user, courseId);
    } catch (error) {
      if (error instanceof ForbiddenException) throw new ForbiddenException(apiError(denied));
      throw error;
    }
  }

  private getUserContext() {
    const req = this.request;
    const { userId, organizationId, role } = req.user as AuthUserContext;
    return { userId, organizationId, role };
  }

  private getRequiredConfig(key: string) {
    const value = this.config.get<string>(key);
    if (!value) {
      this.logger.error(`Missing configuration: ${key}`);
      throw new ForbiddenException(apiError('work.uploadsUnavailable'));
    }
    return value;
  }

  /** Where a student's uploads for an assignment go. */
  private storageKeyPrefix(assignmentId: string, studentId: string) {
    return `assignments/${assignmentId}/${studentId}/`;
  }

  private buildStorageKey(assignmentId: string, studentId: string, fileName: string) {
    return timestampedKey(this.storageKeyPrefix(assignmentId, studentId), fileName);
  }
}
