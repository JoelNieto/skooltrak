import { AuthUserContext } from '@/auth';
import { MyOrganization, MySchool } from '@/shared';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SchoolsService } from '../schools/schools.service';

/**
 * MOB-001-S02: the caller's own organizations and schools. Tenancy (FRD §5): only organizations
 * where the caller has a `Parent` profile with at least one linked child, and only the schools
 * those children attend. A user without such a profile gets an empty list.
 */
@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schools: SchoolsService,
  ) {}

  async organizations(user: AuthUserContext | undefined, activeOrganizationId: string | null): Promise<MyOrganization[]> {
    if (!user?.userId) throw new UnauthorizedException('No autenticado');
    const parents = await this.prisma.parent.findMany({
      where: { userId: user.userId, students: { some: {} } },
      select: {
        organization: { select: { id: true, name: true } },
        students: {
          select: {
            id: true,
            firstName: true,
            fatherName: true,
            classGroup: { select: { name: true } },
            school: {
              select: {
                id: true,
                name: true,
                shortName: true,
                logo: true,
                primaryColor: true,
                secondaryColor: true,
                tertiaryColor: true,
              },
            },
          },
        },
      },
    });

    const organizations: MyOrganization[] = [];
    for (const parent of parents) {
      const schools = new Map<string, MySchool & { logo: string }>();
      for (const student of parent.students) {
        const s = student.school;
        const school =
          schools.get(s.id) ??
          schools
            .set(s.id, {
              id: s.id,
              name: s.name,
              shortName: s.shortName,
              logo: s.logo,
              logoUrl: null,
              primaryColor: s.primaryColor,
              secondaryColor: s.secondaryColor,
              tertiaryColor: s.tertiaryColor,
              children: [],
            })
            .get(s.id)!;
        school.children.push({
          id: student.id,
          name: `${student.firstName} ${student.fatherName}`.trim(),
          classGroup: student.classGroup?.name ?? null,
        });
      }
      const resolved = await Promise.all(
        [...schools.values()].map(async ({ logo, ...school }) => ({
          ...school,
          logoUrl: await this.schools.getLogoUrl(logo).catch(() => null),
          children: school.children.sort((a, b) => a.name.localeCompare(b.name)),
        })),
      );
      organizations.push({
        id: parent.organization.id,
        name: parent.organization.name,
        active: parent.organization.id === activeOrganizationId,
        schools: resolved.sort((a, b) => a.name.localeCompare(b.name)),
      });
    }
    return organizations.sort((a, b) => a.name.localeCompare(b.name));
  }
}
