import { AuthUserContext, Language, resolveLanguage } from '@/auth';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { requireOrganization } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { OrganizationLanguage } from './dto/organization-language.dto';

export const ORGANIZATION_ADMIN_REQUIRED = 'Debes administrar esta organización para ver o cambiar su idioma';

/** `Member.role` values that administer an organization. */
const MEMBER_ADMIN_ROLES = ['owner', 'admin'];

/** LOC-001: the interface language of the caller's active organization (FR .3, BR .6). */
@Injectable()
export class OrganizationLanguageService {
  constructor(private readonly prisma: PrismaService) {}

  async find(user: AuthUserContext | undefined): Promise<OrganizationLanguage> {
    const organizationId = await this.administeredOrganization(user);
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { defaultLanguage: true },
    });
    return this.answer(organizationId, organization.defaultLanguage);
  }

  async update(user: AuthUserContext | undefined, defaultLanguage: Language): Promise<OrganizationLanguage> {
    const organizationId = await this.administeredOrganization(user);
    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data: { defaultLanguage },
      select: { defaultLanguage: true },
    });
    return this.answer(organizationId, organization.defaultLanguage);
  }

  /**
   * The caller's active organization, when they administer it: a platform admin, someone whose home
   * organization it is (their role there passed `PermissionsGuard`), or its owner or admin member.
   */
  private async administeredOrganization(user: AuthUserContext | undefined): Promise<string> {
    const organizationId = requireOrganization(user);
    const { userId, role } = user as AuthUserContext;
    if (role.toUpperCase() === 'SYSADMIN') return organizationId;

    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        organizationId: true,
        members: { where: { organizationId, role: { in: MEMBER_ADMIN_ROLES } }, select: { id: true } },
      },
    });
    if (account?.organizationId === organizationId || account?.members.length) return organizationId;
    throw new ForbiddenException(ORGANIZATION_ADMIN_REQUIRED);
  }

  private async answer(organizationId: string, stored: string): Promise<OrganizationLanguage> {
    return { defaultLanguage: resolveLanguage(null, stored), followers: await this.followers(organizationId) };
  }

  /**
   * People with no language of their own who belong to the organization, each counted once. Accounts
   * with a ban in force (deleted ones among them) are left out, as `BetterAuthGuard` defines it.
   */
  private followers(organizationId: string): Promise<number> {
    return this.prisma.user.count({
      where: {
        language: null,
        AND: [
          { OR: [{ organizationId }, { members: { some: { organizationId } } }] },
          { OR: [{ banned: false }, { banExpires: { lte: new Date() } }] },
        ],
      },
    });
  }
}
