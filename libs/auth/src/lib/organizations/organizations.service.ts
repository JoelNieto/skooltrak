import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CreateOrganizationInput } from './dto/create-organization.input';
import { UpdateOrganizationInput } from './dto/update-organization.input';
import { orgInvitationState } from './org-invitation-state';
import { pickFields, requireText } from '../pick-fields';

const ORGANIZATION_FIELDS = ['name', 'description', 'active'] as const;

@Injectable()
export class OrganizationsService {
  constructor(private prisma: PrismaService) {}

  /** BR-MOB-001.3: whether the user belongs to the organization (Better Auth `Member`). */
  async isMember(userId: string, organizationId: string): Promise<boolean> {
    return (await this.prisma.member.count({ where: { userId, organizationId } })) > 0;
  }

  create(createOrganizationInput: CreateOrganizationInput) {
    return this.prisma.organization.create({ data: pickFields(createOrganizationInput, ORGANIZATION_FIELDS) });
  }

  /** Organizations with their latest admin invitation and its derived state (IAM-001 FR .4). */
  async findAll() {
    const organizations = await this.prisma.organization.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        adminInvitations: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, email: true, firstName: true, lastName: true, status: true, expiresAt: true, createdAt: true },
        },
      },
    });
    return organizations.map(({ adminInvitations, ...organization }) => {
      const latest = adminInvitations[0];
      return {
        ...organization,
        adminInvitation: latest ? { ...latest, state: orgInvitationState(latest) } : null,
      };
    });
  }

  findOne(id: string) {
    return this.prisma.organization.findUnique({ where: { id } });
  }

  update(id: string, updateOrganizationInput: UpdateOrganizationInput) {
    return this.prisma.organization.update({
      where: { id: requireText(id, 'id') },
      data: pickFields(updateOrganizationInput, ORGANIZATION_FIELDS),
    });
  }

  remove(id: string) {
    return this.prisma.organization.delete({ where: { id } });
  }
}
