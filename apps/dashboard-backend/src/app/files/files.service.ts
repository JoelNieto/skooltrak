import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { $Enums, Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, Scope } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { isIssuedKey, TIMESTAMPED_NAME, timestampedKey } from '../issued-upload-key';
import { listOrderBy, ListSorts } from '../list-order';
import { PrismaService } from '../prisma.service';
import { CreateFileInput } from './dto/create-file.input';

import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import { CreateFileUploadInput } from './dto/create-file-upload.input';
import { FetchCourseFilesInput } from './dto/fetch-course-files.input';
import { RemoveShareInput } from './dto/remove-share.input';
import { FileShareTargetType, ShareFileInput } from './dto/share-file.input';
import { UpdateShareInput } from './dto/update-share.input';
import { pickFields, requireText } from '@/auth/pick-fields';
import { apiError } from '@/auth/errors';

type AccessContext = {
  schoolIds: string[];
  classGroupIds: string[];
  courseIds: string[];
  /**
   * Colleagues' courses a homeroom teacher may read (ACA-001 BR .16): their group's students are
   * enrolled. Files shared with these courses are listed on the course page and open as VIEW,
   * whatever the share's permission; they never grant EDIT.
   */
  viewCourseIds: string[];
};

type AuthUserContext = {
  userId: string;
  organizationId?: string | null;
};

/** The columns the file lists sort by (the table's uiSortHeader keys). */
const FILE_SORTS = {
  name: (d) => ({ name: d }),
  mimeType: (d) => ({ mimeType: d }),
  size: (d) => ({ size: d }),
  updatedAt: (d) => ({ updatedAt: d }),
} satisfies ListSorts<Prisma.FileOrderByWithRelationInput>;

/** A file as responses show it: without its storage key. */
function withoutStorageKey<T extends { storageKey: string }>(file: T): Omit<T, 'storageKey'> {
  const shown: Omit<T, 'storageKey'> & { storageKey?: string } = { ...file };
  delete shown.storageKey;
  return shown;
}

/** A share request's own fields; the file and the target must be named. */
function shareFields<T extends RemoveShareInput, K extends keyof T & string = never>(body: T, extra: K[] = []) {
  const picked = pickFields(body, ['fileId', 'targetType', 'targetId', ...extra] as (K | keyof RemoveShareInput)[]);
  requireText(picked.fileId, 'fileId');
  requireText(picked.targetId, 'targetId');
  return picked as Pick<T, K | keyof RemoveShareInput>;
}

@Injectable({ scope: Scope.REQUEST })
export class FilesService {
  private readonly fileInclude: Prisma.FileInclude = {
    owner: true,
    sharesUsers: { include: { user: true } },
    sharesSchools: { include: { school: true } },
    sharesClassGroups: { include: { classGroup: true } },
    sharesCourses: { include: { course: true } },
  };
  private storageClient?: { client: S3Client; bucket: string };

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  /**
   * The R2 client, built on first use: listing and sharing files never touch storage, so a missing
   * R2 configuration must only fail the upload/download calls, not the whole service.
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

  async create(createFileInput: CreateFileInput) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const data = pickFields(createFileInput, ['name', 'mimeType', 'size', 'storageKey']);
    await this.assertIssuedKey(data.storageKey, userId, organizationId);

    const file = await this.prisma.file.create({
      data: { ...data, ownerId: userId, organizationId },
      include: this.fileInclude,
    });
    return withoutStorageKey(file);
  }

  async findAccessible(query: FetchDataQueryDto) {
    const { userId, organizationId } = this.getUserContext();
    const { search } = query;
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const orConditions: Prisma.FileWhereInput[] = [{ ownerId: userId }, { sharesUsers: { some: { userId } } }];

    if (accessContext.schoolIds.length > 0) {
      orConditions.push({
        sharesSchools: { some: { schoolId: { in: accessContext.schoolIds } } },
      });
    }

    if (accessContext.classGroupIds.length > 0) {
      orConditions.push({
        sharesClassGroups: {
          some: { classGroupId: { in: accessContext.classGroupIds } },
        },
      });
    }

    if (accessContext.courseIds.length > 0) {
      orConditions.push({
        sharesCourses: { some: { courseId: { in: accessContext.courseIds } } },
      });
    }

    const where: Prisma.FileWhereInput = {
      organizationId,
      deletedAt: null,
      OR: orConditions,
      name: search ? { contains: search, mode: 'insensitive' } : undefined,
    };
    const [files, total] = await this.prisma.$transaction([
      this.prisma.file.findMany({
        where,
        skip: query.skip,
        take: query.pageSize,
        orderBy: listOrderBy<Prisma.FileOrderByWithRelationInput>(query, FILE_SORTS, {
          orderBy: 'updatedAt',
          orderDirection: 'desc',
        }),
        include: this.fileInclude,
      }),
      this.prisma.file.count({ where }),
    ]);

    return new PaginatedResponseDto(
      files.map((file) => ({
        ...withoutStorageKey(file),
        access: this.resolvePermission(file, userId, accessContext),
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findOwned(query: FetchDataQueryDto) {
    const { userId, organizationId } = this.getUserContext();
    const { search } = query;
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const where: Prisma.FileWhereInput = {
      organizationId,
      deletedAt: null,
      ownerId: userId,
      name: search ? { contains: search, mode: 'insensitive' } : undefined,
    };
    const [files, total] = await this.prisma.$transaction([
      this.prisma.file.findMany({
        where,
        skip: query.skip,
        take: query.pageSize,
        orderBy: listOrderBy<Prisma.FileOrderByWithRelationInput>(query, FILE_SORTS, {
          orderBy: 'updatedAt',
          orderDirection: 'desc',
        }),
        include: this.fileInclude,
      }),
      this.prisma.file.count({ where }),
    ]);

    return new PaginatedResponseDto(
      files.map((file) => ({
        ...withoutStorageKey(file),
        access: $Enums.FilePermission.EDIT,
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findSharedWithMe(query: FetchDataQueryDto) {
    const { userId, organizationId } = this.getUserContext();
    const { search } = query;
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const orConditions: Prisma.FileWhereInput[] = [{ sharesUsers: { some: { userId } } }];

    if (accessContext.schoolIds.length > 0) {
      orConditions.push({
        sharesSchools: { some: { schoolId: { in: accessContext.schoolIds } } },
      });
    }

    if (accessContext.classGroupIds.length > 0) {
      orConditions.push({
        sharesClassGroups: {
          some: { classGroupId: { in: accessContext.classGroupIds } },
        },
      });
    }

    if (accessContext.courseIds.length > 0) {
      orConditions.push({
        sharesCourses: { some: { courseId: { in: accessContext.courseIds } } },
      });
    }

    const where: Prisma.FileWhereInput = {
      organizationId,
      deletedAt: null,
      ownerId: { not: userId },
      OR: orConditions,
      name: search ? { contains: search, mode: 'insensitive' } : undefined,
    };
    const [files, total] = await this.prisma.$transaction([
      this.prisma.file.findMany({
        where,
        skip: query.skip,
        take: query.pageSize,
        orderBy: listOrderBy<Prisma.FileOrderByWithRelationInput>(query, FILE_SORTS, {
          orderBy: 'updatedAt',
          orderDirection: 'desc',
        }),
        include: this.fileInclude,
      }),
      this.prisma.file.count({ where }),
    ]);

    return new PaginatedResponseDto(
      files.map((file) => ({
        ...withoutStorageKey(file),
        access: this.resolvePermission(file, userId, accessContext),
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findByCourse(query: FetchCourseFilesInput) {
    const { userId, organizationId } = this.getUserContext();
    const { search } = query;
    const courseId = requireText(query.courseId, 'courseId');
    Logger.log(`Finding files for course ${courseId} with query: ${JSON.stringify(query)}`, 'FilesService');
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const orConditions: Prisma.FileWhereInput[] = [{ ownerId: userId }, { sharesUsers: { some: { userId } } }];

    if (accessContext.schoolIds.length > 0) {
      orConditions.push({
        sharesSchools: { some: { schoolId: { in: accessContext.schoolIds } } },
      });
    }

    if (accessContext.classGroupIds.length > 0) {
      orConditions.push({
        sharesClassGroups: {
          some: { classGroupId: { in: accessContext.classGroupIds } },
        },
      });
    }

    const readableCourseIds = [...accessContext.courseIds, ...accessContext.viewCourseIds];
    if (readableCourseIds.length > 0) {
      orConditions.push({
        sharesCourses: { some: { courseId: { in: readableCourseIds } } },
      });
    }

    const where: Prisma.FileWhereInput = {
      organizationId,
      deletedAt: null,
      sharesCourses: { some: { courseId } },
      OR: orConditions,
      name: search ? { contains: search, mode: 'insensitive' } : undefined,
    };
    const [files, total] = await this.prisma.$transaction([
      this.prisma.file.findMany({
        where,
        skip: query.skip,
        take: query.pageSize,
        orderBy: listOrderBy<Prisma.FileOrderByWithRelationInput>(query, FILE_SORTS, {
          orderBy: 'updatedAt',
          orderDirection: 'desc',
        }),
        include: this.fileInclude,
      }),
      this.prisma.file.count({ where }),
    ]);

    return new PaginatedResponseDto(
      files.map((file) => ({
        ...withoutStorageKey(file),
        access: this.resolvePermission(file, userId, accessContext),
      })),
      total,
      query.page,
      query.pageSize,
    );
  }

  async createUploadUrl(input: CreateFileUploadInput) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const course = await this.prisma.course.findFirst({
      where: { id: requireText(input.courseId, 'courseId'), organizationId },
      select: { id: true },
    });

    if (!course) {
      throw new ForbiddenException(apiError('courses.notInOrganization'));
    }

    const storageKey = this.buildStorageKey(input.courseId, userId, input.fileName);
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

  async createDownloadUrl(input: { fileId: string }) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const file = await this.getFileOrThrow(requireText(input.fileId, 'fileId'), organizationId);
    const access = this.resolvePermission(file, userId, accessContext);

    if (!access) {
      throw new ForbiddenException(apiError('work.fileDenied'));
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

  async findOne(id: string) {
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const file = await this.getFileOrThrow(id, organizationId);
    const access = this.resolvePermission(file, userId, accessContext);

    if (!access) {
      throw new ForbiddenException(apiError('work.fileDenied'));
    }

    return { ...withoutStorageKey(file), access };
  }

  async share(body: ShareFileInput) {
    const shareFileInput = shareFields(body, ['permission']);
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const file = await this.getFileOrThrow(shareFileInput.fileId, organizationId);
    this.ensureCanEdit(file, userId, accessContext);

    await this.ensureShareTargetInOrganization(shareFileInput.targetType, shareFileInput.targetId, organizationId);

    await this.upsertShare(shareFileInput);

    return this.loadFileWithAccess(shareFileInput.fileId, organizationId);
  }

  async updateShare(body: UpdateShareInput) {
    const updateShareInput = shareFields(body, ['permission']);
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const file = await this.getFileOrThrow(updateShareInput.fileId, organizationId);
    this.ensureCanEdit(file, userId, accessContext);

    await this.ensureShareTargetInOrganization(updateShareInput.targetType, updateShareInput.targetId, organizationId);

    await this.updateShareRecord(updateShareInput);

    return this.loadFileWithAccess(updateShareInput.fileId, organizationId);
  }

  async removeShare(body: RemoveShareInput) {
    const removeShareInput = shareFields(body);
    const { userId, organizationId } = this.getUserContext();
    if (!organizationId) {
      throw new ForbiddenException(apiError('access.organizationRequired'));
    }

    const accessContext = await this.getAccessContext(userId);
    const file = await this.getFileOrThrow(removeShareInput.fileId, organizationId);
    this.ensureCanEdit(file, userId, accessContext);

    await this.removeShareRecord(removeShareInput);

    return this.loadFileWithAccess(removeShareInput.fileId, organizationId);
  }

  private getUserContext() {
    const req = this.request;
    const { userId, organizationId } = req.user as AuthUserContext;
    return { userId, organizationId };
  }

  private getRequiredConfig(key: string) {
    const value = this.config.get<string>(key);
    if (!value) {
      // Which setting is for whoever runs the server, not for the person asking.
      Logger.error(`Missing configuration: ${key}`, 'FilesService');
      throw new ForbiddenException(apiError('courses.storageUnavailable'));
    }
    return value;
  }

  private buildStorageKey(courseId: string, userId: string, fileName: string) {
    return timestampedKey(`courses/${courseId}/${userId}/`, fileName);
  }

  /** The key issued to this caller for a course of their organization (`buildStorageKey`). */
  private async assertIssuedKey(key: unknown, userId: string, organizationId: string) {
    const courseId = typeof key === 'string' ? key.split('/')[1] : undefined;
    if (!courseId || !isIssuedKey(`courses/${courseId}/${userId}/`, TIMESTAMPED_NAME, key)) {
      throw new BadRequestException("The file isn't valid. Upload it again.");
    }
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId },
      select: { id: true },
    });
    if (!course) {
      throw new ForbiddenException('Course not found in organization.');
    }
  }

  private async loadFileWithAccess(fileId: string, organizationId: string) {
    const { userId } = this.getUserContext();
    const accessContext = await this.getAccessContext(userId);
    const file = await this.getFileOrThrow(fileId, organizationId);
    return { ...withoutStorageKey(file), access: this.resolvePermission(file, userId, accessContext) };
  }

  private async getFileOrThrow(id: string, organizationId: string) {
    const file = await this.prisma.file.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: this.fileInclude,
    });

    if (!file) {
      throw new ForbiddenException(apiError('work.fileNotFound'));
    }

    return file;
  }

  private async getAccessContext(userId: string): Promise<AccessContext> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        student: {
          select: {
            schoolId: true,
            classGroupId: true,
            courseEnrollments: { where: ACTIVE_ENROLLMENT, select: { courseId: true } },
          },
        },
        teacher: {
          select: {
            classGroups: { select: { id: true, schoolId: true } },
            courses: { select: { id: true, schoolId: true } },
          },
        },
      },
    });

    const schoolIds = new Set<string>();
    const classGroupIds = new Set<string>();
    const courseIds = new Set<string>();
    let viewCourseIds: string[] = [];

    if (user?.student) {
      schoolIds.add(user.student.schoolId);
      if (user.student.classGroupId) {
        classGroupIds.add(user.student.classGroupId);
      }
      user.student.courseEnrollments.forEach((e) => courseIds.add(e.courseId));
    }

    if (user?.teacher) {
      user.teacher.classGroups.forEach((group) => {
        classGroupIds.add(group.id);
        schoolIds.add(group.schoolId);
      });
      user.teacher.courses.forEach((course) => {
        courseIds.add(course.id);
        schoolIds.add(course.schoolId);
      });
      const homeroomGroupIds = user.teacher.classGroups.map((g) => g.id);
      if (homeroomGroupIds.length) {
        const homeroomCourses = await this.prisma.course.findMany({
          where: {
            id: { notIn: [...courseIds] },
            enrollments: { some: { ...ACTIVE_ENROLLMENT, student: { classGroupId: { in: homeroomGroupIds } } } },
          },
          select: { id: true },
        });
        viewCourseIds = homeroomCourses.map((c) => c.id);
      }
    }

    return {
      schoolIds: Array.from(schoolIds),
      classGroupIds: Array.from(classGroupIds),
      courseIds: Array.from(courseIds),
      viewCourseIds,
    };
  }

  private resolvePermission(
    file: Prisma.FileGetPayload<{
      include: {
        sharesUsers: true;
        sharesSchools: true;
        sharesClassGroups: true;
        sharesCourses: true;
      };
    }>,
    userId: string,
    accessContext: AccessContext,
  ) {
    if (file.ownerId === userId) {
      return $Enums.FilePermission.EDIT;
    }

    const schoolIds = new Set(accessContext.schoolIds);
    const classGroupIds = new Set(accessContext.classGroupIds);
    const courseIds = new Set(accessContext.courseIds);
    const viewCourseIds = new Set(accessContext.viewCourseIds);

    const hasEdit =
      file.sharesUsers.some((share) => share.userId === userId && share.permission === $Enums.FilePermission.EDIT) ||
      file.sharesSchools.some(
        (share) => schoolIds.has(share.schoolId) && share.permission === $Enums.FilePermission.EDIT,
      ) ||
      file.sharesClassGroups.some(
        (share) => classGroupIds.has(share.classGroupId) && share.permission === $Enums.FilePermission.EDIT,
      ) ||
      file.sharesCourses.some(
        (share) => courseIds.has(share.courseId) && share.permission === $Enums.FilePermission.EDIT,
      );

    if (hasEdit) {
      return $Enums.FilePermission.EDIT;
    }

    const hasView =
      file.sharesUsers.some((share) => share.userId === userId && share.permission === $Enums.FilePermission.VIEW) ||
      file.sharesSchools.some(
        (share) => schoolIds.has(share.schoolId) && share.permission === $Enums.FilePermission.VIEW,
      ) ||
      file.sharesClassGroups.some(
        (share) => classGroupIds.has(share.classGroupId) && share.permission === $Enums.FilePermission.VIEW,
      ) ||
      file.sharesCourses.some(
        (share) => courseIds.has(share.courseId) && share.permission === $Enums.FilePermission.VIEW,
      ) ||
      file.sharesCourses.some((share) => viewCourseIds.has(share.courseId));

    return hasView ? $Enums.FilePermission.VIEW : null;
  }

  private ensureCanEdit(
    file: Prisma.FileGetPayload<{
      include: {
        sharesUsers: true;
        sharesSchools: true;
        sharesClassGroups: true;
        sharesCourses: true;
      };
    }>,
    userId: string,
    accessContext: AccessContext,
  ) {
    const access = this.resolvePermission(file, userId, accessContext);
    if (access !== $Enums.FilePermission.EDIT) {
      throw new ForbiddenException(apiError('courses.fileEditRequired'));
    }
  }

  private async ensureShareTargetInOrganization(
    targetType: FileShareTargetType,
    targetId: string,
    organizationId: string,
  ) {
    switch (targetType) {
      case FileShareTargetType.USER: {
        const user = await this.prisma.user.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!user) {
          throw new ForbiddenException('User target not found in organization.');
        }
        return;
      }
      case FileShareTargetType.SCHOOL: {
        const school = await this.prisma.school.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!school) {
          throw new ForbiddenException('School target not found in organization.');
        }
        return;
      }
      case FileShareTargetType.CLASS_GROUP: {
        const classGroup = await this.prisma.classGroup.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!classGroup) {
          throw new ForbiddenException('Class group target not found in organization.');
        }
        return;
      }
      case FileShareTargetType.COURSE: {
        const course = await this.prisma.course.findFirst({
          where: { id: targetId, organizationId },
          select: { id: true },
        });
        if (!course) {
          throw new ForbiddenException(apiError('courses.notInOrganization'));
        }
        return;
      }
    }
  }

  private async upsertShare(shareFileInput: ShareFileInput) {
    const { fileId, targetId, permission } = shareFileInput;

    switch (shareFileInput.targetType) {
      case FileShareTargetType.USER:
        return this.prisma.fileShareUser.upsert({
          where: { fileId_userId: { fileId, userId: targetId } },
          create: { fileId, userId: targetId, permission },
          update: { permission },
        });
      case FileShareTargetType.SCHOOL:
        return this.prisma.fileShareSchool.upsert({
          where: { fileId_schoolId: { fileId, schoolId: targetId } },
          create: { fileId, schoolId: targetId, permission },
          update: { permission },
        });
      case FileShareTargetType.CLASS_GROUP:
        return this.prisma.fileShareClassGroup.upsert({
          where: { fileId_classGroupId: { fileId, classGroupId: targetId } },
          create: { fileId, classGroupId: targetId, permission },
          update: { permission },
        });
      case FileShareTargetType.COURSE:
        return this.prisma.fileShareCourse.upsert({
          where: { fileId_courseId: { fileId, courseId: targetId } },
          create: { fileId, courseId: targetId, permission },
          update: { permission },
        });
    }
  }

  private async updateShareRecord(updateShareInput: UpdateShareInput) {
    const { fileId, targetId, permission } = updateShareInput;

    switch (updateShareInput.targetType) {
      case FileShareTargetType.USER:
        return this.prisma.fileShareUser.update({
          where: { fileId_userId: { fileId, userId: targetId } },
          data: { permission },
        });
      case FileShareTargetType.SCHOOL:
        return this.prisma.fileShareSchool.update({
          where: { fileId_schoolId: { fileId, schoolId: targetId } },
          data: { permission },
        });
      case FileShareTargetType.CLASS_GROUP:
        return this.prisma.fileShareClassGroup.update({
          where: { fileId_classGroupId: { fileId, classGroupId: targetId } },
          data: { permission },
        });
      case FileShareTargetType.COURSE:
        return this.prisma.fileShareCourse.update({
          where: { fileId_courseId: { fileId, courseId: targetId } },
          data: { permission },
        });
    }
  }

  private async removeShareRecord(removeShareInput: RemoveShareInput) {
    const { fileId, targetId } = removeShareInput;

    switch (removeShareInput.targetType) {
      case FileShareTargetType.USER:
        return this.prisma.fileShareUser.delete({
          where: { fileId_userId: { fileId, userId: targetId } },
        });
      case FileShareTargetType.SCHOOL:
        return this.prisma.fileShareSchool.delete({
          where: { fileId_schoolId: { fileId, schoolId: targetId } },
        });
      case FileShareTargetType.CLASS_GROUP:
        return this.prisma.fileShareClassGroup.delete({
          where: { fileId_classGroupId: { fileId, classGroupId: targetId } },
        });
      case FileShareTargetType.COURSE:
        return this.prisma.fileShareCourse.delete({
          where: { fileId_courseId: { fileId, courseId: targetId } },
        });
    }
  }
}
