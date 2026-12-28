import { FetchDataQueryDto } from '@/api-contracts';
import { Injectable, Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { errorSummary } from '../error-summary';
import { OnboardingStep } from '../onboarding-step';
import { PrismaService } from '../prisma.service';
import { sendUserInvitation } from '../resend.service';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateUserInput } from './dto/update-user.input';
import { pickFields, requireText } from '../pick-fields';

/** The columns of a user a platform admin's form sets. */
const USER_FIELDS = ['email', 'firstName', 'lastName', 'password', 'roleId', 'organizationId'] as const;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private prisma: PrismaService) {}

  getRandomPastelColor() {
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 70%, 80%)`;
  }

  async create(body: CreateUserInput) {
    // Platform admins only: the organization and role are chosen in their form.
    const createUserInput = pickFields(body, USER_FIELDS);
    const password = bcrypt.hashSync(createUserInput.password, 10);

    // Look up the role to check if it's a TEACHER
    const role = createUserInput.roleId
      ? await this.prisma.role.findUnique({
          where: { id: createUserInput.roleId },
        })
      : null;

    const isTeacher = role?.name === 'TEACHER';

    const user = await this.prisma.user.create({
      data: {
        ...createUserInput,
        color: this.getRandomPastelColor(),
        password,
        emailVerified: isTeacher ? false : undefined,
        onboardingStep: isTeacher ? OnboardingStep.COMPLETED : undefined,
      },
      include: {
        role: { include: { permissions: true } },
        organization: true,
      },
    });

    if (isTeacher) {
      // Create Account record for Better Auth credential login
      await this.prisma.account.create({
        data: {
          id: randomUUID(),
          accountId: user.id,
          providerId: 'credential',
          userId: user.id,
          password,
        },
      });

      // Fetch organization name for the welcome email
      const organization = createUserInput.organizationId
        ? await this.prisma.organization.findUnique({
            where: { id: createUserInput.organizationId },
            select: { name: true },
          })
        : null;

      // Send welcome invitation email
      try {
        await sendUserInvitation({
          prisma: this.prisma,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          role: 'teacher',
          organizationName: organization?.name || 'Skooltrak',
        });
        this.logger.log(`Welcome invitation sent to user ${user.id}`);
      } catch (error) {
        // Log error but don't fail the creation
        this.logger.error(`Failed to send welcome invitation to user ${user.id}: ${errorSummary(error)}`);
      }
    }

    return user;
  }

  findAll(fetchDataInput: FetchDataQueryDto) {
    const { skip, pageSize, search } = fetchDataInput;
    return this.prisma.user.findMany({
      include: {
        role: { include: { permissions: true } },
        organization: true,
      },
      skip,
      take: pageSize,
      where: {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      },
    });
  }

  count(fetchDataInput: FetchDataQueryDto) {
    const { search } = fetchDataInput;
    return this.prisma.user.count({
      where: {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      },
    });
  }

  findOne(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        role: { include: { permissions: true } },
        organization: true,
      },
    });
  }

  update(id: string, updateUserInput: UpdateUserInput) {
    const data = pickFields(updateUserInput, [...USER_FIELDS, 'themePreference', 'image']);
    // An empty password means it stays as it is.
    if (data.password) {
      data.password = bcrypt.hashSync(data.password, 10);
    } else {
      delete data.password;
    }
    return this.prisma.user.update({
      where: { id: requireText(id, 'id') },
      data,
      include: {
        role: { include: { permissions: true } },
        organization: true,
      },
    });
  }

  remove(id: string) {
    return this.prisma.user.delete({ where: { id } });
  }
}
