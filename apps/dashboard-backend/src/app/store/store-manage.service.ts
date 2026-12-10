import { $Enums } from '@generated/prisma';
import { ConflictException, ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { SchoolsService } from '../schools/schools.service';
import { OPEN_ORDER_STATUSES, STORE_SCHOOL_DENIED, STORE_TRANSITION_DENIED, StoreCaller } from './store-access';

/** FR-STO-001.1 / .2: which schools of the organization have a store, and switching it on or off. */
@Injectable({ scope: Scope.REQUEST })
export class StoreManageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schoolsService: SchoolsService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get orgId(): string {
    const id = (this.request.user as StoreCaller | undefined)?.organizationId;
    if (!id) throw new ForbiddenException('Organización requerida.');
    return id;
  }

  private async ensureSchoolInOrg(schoolId: string) {
    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organizationId: this.orgId },
      select: { id: true, storeSettings: { select: { status: true } } },
    });
    if (!school) throw new ForbiddenException(STORE_SCHOOL_DENIED);
    return school;
  }

  async listSchools() {
    const schools = await this.prisma.school.findMany({
      where: { organizationId: this.orgId },
      select: {
        id: true,
        name: true,
        shortName: true,
        logo: true,
        slug: true,
        storeSettings: { select: { status: true } },
      },
      orderBy: { name: 'asc' },
    });
    const schoolIds = schools.map((s) => s.id);
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [month, open] = await Promise.all([
      this.prisma.storeOrder.groupBy({
        by: ['schoolId'],
        where: { schoolId: { in: schoolIds }, createdAt: { gte: monthStart }, status: { not: 'CANCELLED' } },
        _count: { _all: true },
      }),
      this.prisma.storeOrder.groupBy({
        by: ['schoolId'],
        where: { schoolId: { in: schoolIds }, status: { in: OPEN_ORDER_STATUSES } },
        _count: { _all: true },
      }),
    ]);
    const monthBySchool = new Map(month.map((r) => [r.schoolId, r._count._all]));
    const openBySchool = new Map(open.map((r) => [r.schoolId, r._count._all]));
    return Promise.all(
      schools.map(async (s) => ({
        schoolId: s.id,
        name: s.name,
        shortName: s.shortName,
        logoUrl: s.logo?.trim() ? await this.schoolsService.getLogoUrl(s.logo) : null,
        slug: s.slug,
        status: s.storeSettings?.status ?? ('OFF' as $Enums.StoreStatus),
        ordersThisMonth: monthBySchool.get(s.id) ?? 0,
        openOrders: openBySchool.get(s.id) ?? 0,
      })),
    );
  }

  /**
   * On: a store that is OFF becomes DRAFT, one already on stays as it is. Off: OFF. Products,
   * categories and orders are never touched, so switching on again brings them back (BR-STO-001.7).
   */
  async setEnabled(schoolId: string, enabled: boolean) {
    const school = await this.ensureSchoolInOrg(schoolId);
    const current = school.storeSettings?.status ?? 'OFF';
    if (enabled) {
      if (current !== 'OFF') return { schoolId, status: current };
      await this.prisma.storeSettings.upsert({
        where: { schoolId },
        create: { schoolId, status: 'DRAFT' },
        update: { status: 'DRAFT' },
      });
      return { schoolId, status: 'DRAFT' as $Enums.StoreStatus };
    }
    if (current === 'OFF') return { schoolId, status: current };
    await this.prisma.storeSettings.update({ where: { schoolId }, data: { status: 'OFF' } });
    return { schoolId, status: 'OFF' as $Enums.StoreStatus };
  }

  /** BR-STO-001.1: in this slice the only move is DRAFT to OPEN (pause and the rest come in S02). */
  async changeStatus(schoolId: string, target: $Enums.StoreStatus) {
    const school = await this.ensureSchoolInOrg(schoolId);
    const current = school.storeSettings?.status ?? 'OFF';
    if (current !== 'DRAFT' || target !== 'OPEN') {
      throw new ConflictException(STORE_TRANSITION_DENIED);
    }
    await this.prisma.storeSettings.update({ where: { schoolId }, data: { status: 'OPEN' } });
    return { schoolId, status: 'OPEN' as $Enums.StoreStatus };
  }
}
