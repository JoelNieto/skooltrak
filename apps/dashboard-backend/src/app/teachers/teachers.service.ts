import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import { OnboardingStep, sendUserInvitation } from '@/auth';
import { Prisma } from '@generated/prisma';
import { ConflictException, Inject, Injectable, Logger, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import { Request } from 'express';
import { PrismaService, TEACHER_PERSONAL_DETAILS } from '../prisma.service';
import { CreateTeacherInput } from './dto/create-teacher.input';
import { UpdateTeacherInput } from './dto/update-teacher.input';
import { listOrderBy, ListSorts } from '../list-order';

export const EMAIL_IN_OTHER_ORGANIZATION = 'Ese correo ya pertenece a una cuenta de otra organización';

/** The columns the list sorts by (the table's uiSortHeader keys). */
const TEACHER_SORTS = {
  name: (d) => [{ firstName: d }, { fatherName: d }],
  createdAt: (d) => ({ createdAt: d }),
  updatedAt: (d) => ({ updatedAt: d }),
} satisfies ListSorts<Prisma.TeacherOrderByWithRelationInput>;

@Injectable({ scope: Scope.REQUEST })
export class TeachersService {
  private readonly logger = new Logger(TeachersService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {
    //this.initColors();
  }
  async create(createTeacherInput: CreateTeacherInput) {
    const { email, ...rest } = createTeacherInput;
    const role = await this.prisma.role.findFirstOrThrow({
      where: {
        organizationId: null,
        name: 'TEACHER',
      },
    });

    // Get organization name for the welcome email
    const organization = await this.prisma.organization.findUnique({
      where: { id: createTeacherInput.organizationId },
      select: { name: true },
    });

    // Random, high-entropy placeholder secret. Never derived from the document
    // ID (low-entropy, often known). Usable only after the user sets their own
    // password via the invitation reset link.
    const hashedPassword = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: { teacher: true },
    });

    if (existingUser?.teacher) {
      throw new ConflictException('Teacher already exists, contact support');
    }
    // An account of another organization is never taken over (its role, organization and password
    // would all change).
    if (existingUser?.organizationId && existingUser.organizationId !== createTeacherInput.organizationId) {
      throw new ConflictException(EMAIL_IN_OTHER_ORGANIZATION);
    }

    let userId: string;
    if (existingUser) {
      await this.prisma.user.update({
        where: { id: existingUser.id },
        data: {
          firstName: rest.firstName,
          lastName: rest.fatherName,
          organizationId: createTeacherInput.organizationId,
          roleId: role.id,
          password: hashedPassword,
          onboardingStep: OnboardingStep.COMPLETED, // Admin-created teachers skip onboarding
        },
      });
      userId = existingUser.id;

      const credentialAccount = await this.prisma.account.findFirst({
        where: { userId: existingUser.id, providerId: 'credential' },
      });
      if (credentialAccount) {
        await this.prisma.account.update({
          where: { id: credentialAccount.id },
          data: { password: hashedPassword },
        });
      } else {
        await this.prisma.account.create({
          data: {
            id: randomUUID(),
            accountId: userId,
            providerId: 'credential',
            userId,
            password: hashedPassword,
          },
        });
      }
    } else {
      const user = await this.prisma.user.create({
        data: {
          firstName: rest.firstName,
          lastName: rest.fatherName,
          email: email,
          color: this.getRandomPastelColor(),
          password: hashedPassword,
          organizationId: createTeacherInput.organizationId,
          roleId: role.id,
          emailVerified: false, // Will be verified when user clicks the email link
          onboardingStep: OnboardingStep.COMPLETED, // Admin-created teachers skip onboarding
        },
      });
      userId = user.id;

      await this.prisma.account.create({
        data: {
          id: randomUUID(),
          accountId: user.id,
          providerId: 'credential',
          userId: user.id,
          password: hashedPassword,
        },
      });
    }

    const teacher = await this.prisma.teacher.create({
      data: {
        ...rest,
        userId,
      },
    });

    // Send welcome invitation email
    try {
      await sendUserInvitation({
        prisma: this.prisma,
        email,
        name: `${rest.firstName} ${rest.fatherName}`,
        role: 'teacher',
        organizationName: organization?.name || 'Skooltrak',
      });
      await this.prisma.invitationStatus.upsert({
        where: { userId },
        create: { userId, status: 'SENT' },
        update: { status: 'SENT' },
      });
      await this.prisma.onboardingAuditLog.create({
        data: {
          action: 'INVITATION_CREATED',
          userId,
          organizationId: createTeacherInput.organizationId,
          detail: `email=${email}`,
        },
      });
      this.logger.log(`Welcome invitation sent to teacher: ${email}`);
    } catch (error) {
      // Record the failure so admins can see + retry; don't fail the creation.
      await this.prisma.invitationStatus.upsert({
        where: { userId },
        create: { userId, status: 'FAILED', detail: (error as Error).message },
        update: { status: 'FAILED', detail: (error as Error).message },
      });
      await this.prisma.onboardingAuditLog.create({
        data: {
          action: 'INVITATION_EMAIL_FAILED',
          userId,
          organizationId: createTeacherInput.organizationId,
          detail: `create: ${(error as Error).message}`,
        },
      });
      this.logger.error(`Failed to send welcome invitation to ${email}:`, error);
    }

    return teacher;
  }

  async initColors() {
    const users = await this.prisma.user.findMany();
    const update = users.map((user) => {
      return this.prisma.user.update({
        where: { id: user.id },
        data: { color: this.getRandomPastelColor() },
      });
    });

    await Promise.all(update);
  }

  getRandomPastelColor() {
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 70%, 70%)`;
  }

  async findAll(fetchDataInput: FetchDataQueryDto) {
    const { skip, pageSize, page, search, orderBy, orderDirection } = fetchDataInput;
    const req = this.request;
    const { organizationId } = req.user as any;

    const orConditions: Prisma.TeacherWhereInput[] = [
      { firstName: { contains: search, mode: 'insensitive' } },
      { fatherName: { contains: search, mode: 'insensitive' } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
    ];
    const [data, total] = await this.prisma.$transaction([
      this.prisma.teacher.findMany({
        where: {
          organizationId,
          OR: orConditions,
        },
        include: { user: true },
        skip,
        take: pageSize,
        orderBy: listOrderBy<Prisma.TeacherOrderByWithRelationInput>({ orderBy, orderDirection }, TEACHER_SORTS, {
          orderBy: 'name',
          orderDirection: 'asc',
        }),
      }),
      this.prisma.teacher.count({
        where: {
          organizationId,
          OR: orConditions,
        },
      }),
    ]);
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  findManyByOrganizationId(organizationId: string) {
    return this.prisma.teacher.findMany({
      where: { organizationId },
      include: { user: true },
    });
  }

  findOne(id: string) {
    return this.prisma.teacher.findUnique({
      where: { id },
      // The profile page: the only read that brings back personal details (prisma.service.ts).
      omit: TEACHER_PERSONAL_DETAILS,
      include: {
        user: { select: { id: true, email: true, color: true, emailVerified: true } },
        classGroups: true,
        courses: true,
        assignments: true,
        subjects: true,
      },
    });
  }

  findCount(fetchDataInput: FetchDataQueryDto) {
    const { search } = fetchDataInput;
    const req = this.request;
    const { organizationId } = req.user as any;
    return this.prisma.teacher.count({
      where: {
        organizationId,
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { fatherName: { contains: search, mode: 'insensitive' } },
          { user: { email: { contains: search, mode: 'insensitive' } } },
        ],
      },
    });
  }

  async update(id: string, updateTeacherInput: UpdateTeacherInput) {
    // Extract email and other non-Teacher fields
    const { email, organizationId, ...teacherData } = updateTeacherInput as any;

    // Update teacher data (excluding email which belongs to User)
    const teacher = await this.prisma.teacher.update({
      where: { id },
      data: teacherData,
      include: { user: { select: { id: true, email: true } } },
    });

    // If email was provided and changed, update the user's email
    if (email && teacher.user && email !== teacher.user.email) {
      // teacher.user.id is guaranteed by the include above; guard to satisfy TS when it may be null
      const userId = teacher.user.id;
      if (userId) {
        await this.prisma.user.update({
          where: { id: userId },
          data: { email },
        });
      }
    }

    return teacher;
  }

  remove(id: string) {
    return this.prisma.teacher.delete({ where: { id } });
  }
}
