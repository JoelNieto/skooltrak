import { apiError } from '@/auth/errors';
import { $Enums, Prisma } from '@generated/prisma';
import { ForbiddenException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { SchoolsService } from '../schools/schools.service';
import {
  assertStoreAvailable,
  effectiveStoreStatus,
  isStoreAdmin,
  isStudentCaller,
  isStoreManagerOf,
  StoreCaller,
  visibleStoreStatuses,
} from './store-access';
import { catalogFlags } from './store-catalog';
import { withPhotoLink } from './store-product-photo';
import { StoreProductPhotoStorage } from './store-product-photo-storage';
import { visibleProductWhere } from './store-visibility';

const productInclude = {
  category: true,
  variants: { orderBy: { sortOrder: 'asc' as const } },
} as const;

@Injectable()
export class StorePublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schoolsService: SchoolsService,
    @Inject(REQUEST) private readonly request: Request,
    @Optional() private readonly photos?: StoreProductPhotoStorage,
  ) {}

  private get caller(): StoreCaller | undefined {
    return this.request.user as StoreCaller | undefined;
  }

  private get orgId(): string {
    const id = this.caller?.organizationId;
    if (!id) throw new ForbiddenException(apiError('store.organizationRequired'));
    return id;
  }

  /** BR-STO-001.3: OPEN/PAUSED stores, plus DRAFT ones for admins and for the school's managers (S03). */
  private visibleStore(): Prisma.SchoolWhereInput {
    const statuses = visibleStoreStatuses(this.caller);
    const userId = this.caller?.userId;
    return {
      OR: [
        { storeSettings: { is: { status: { in: statuses } } } },
        ...(userId && !statuses.includes('DRAFT')
          ? [{ storeSettings: { is: { status: 'DRAFT' as const } }, storeManagers: { some: { userId } } }]
          : []),
      ],
    };
  }

  /** BR-STO-001.3: the caller's organization's OPEN/PAUSED stores, plus DRAFT ones for admins and managers. */
  async publicSchoolsDirectory() {
    const rows = await this.prisma.school.findMany({
      where: {
        organizationId: this.orgId,
        slug: { not: null },
        ...this.visibleStore(),
      },
      select: { id: true, name: true, slug: true, currencyCode: true, logo: true },
      orderBy: { name: 'asc' },
    });
    const filtered = rows.filter((r): r is typeof r & { slug: string } => r.slug != null && r.slug.length > 0);
    return Promise.all(
      filtered.map(async (r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        currencyCode: r.currencyCode,
        logoUrl: r.logo?.trim() ? await this.schoolsService.getLogoUrl(r.logo) : null,
      })),
    );
  }

  async schoolBySlug(slug: string) {
    const school = await this.prisma.school.findFirst({
      where: {
        slug,
        organizationId: this.orgId,
        ...this.visibleStore(),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        currencyCode: true,
        logo: true,
        storeSettings: true,
      },
    });
    if (!school?.slug) {
      throw new NotFoundException(apiError('store.unavailable'));
    }
    const logoUrl = school.logo?.trim() ? await this.schoolsService.getLogoUrl(school.logo) : null;
    const userId = this.caller?.userId;
    const reopenSubscribed =
      !!userId && (await this.prisma.storeReopenSubscription.count({ where: { schoolId: school.id, userId } })) > 0;
    return {
      id: school.id,
      name: school.name,
      slug: school.slug,
      currencyCode: school.currencyCode,
      logoUrl,
      store: { ...this.storefront(school.storeSettings), reopenSubscribed },
      // STO-001-S07 BR .12: a student browses but doesn't buy; the storefront hides buying for them.
      canBuy: !isStudentCaller(this.caller),
      // STO-001-S03: the storefront shows *Administrar tienda* to admins and to the school's managers.
      canOperate: isStoreAdmin(this.caller) || (await isStoreManagerOf(this.prisma, this.caller, school.id)),
    };
  }

  /** What the storefront shows of the store itself: its name, pickup and, while paused, the message (S02). */
  private storefront(
    settings: {
      status: $Enums.StoreStatus;
      name: string;
      description: string | null;
      pickupEnabled: boolean;
      classroomDeliveryEnabled: boolean;
      pickupLocation: string | null;
      pickupHours: string | null;
      cardEnabled: boolean;
      useSchoolBranding: boolean;
      pauseMessage: string | null;
      reopensAt: Date | null;
    } | null,
  ) {
    const status = effectiveStoreStatus(settings);
    const paused = status === 'PAUSED';
    return {
      status,
      name: settings?.name?.trim() || null,
      description: settings?.description ?? null,
      pickupEnabled: settings?.pickupEnabled ?? true,
      classroomDeliveryEnabled: settings?.classroomDeliveryEnabled ?? false,
      cardEnabled: settings?.cardEnabled ?? true,
      useSchoolBranding: settings?.useSchoolBranding ?? true,
      pickupLocation: settings?.pickupEnabled ? (settings.pickupLocation ?? null) : null,
      pickupHours: settings?.pickupEnabled ? (settings.pickupHours ?? null) : null,
      pauseMessage: paused ? (settings?.pauseMessage ?? null) : null,
      reopensAt: paused ? (settings?.reopensAt ?? null) : null,
    };
  }

  async publicStoreCategories(schoolId: string) {
    await assertStoreAvailable(this.prisma, this.caller, schoolId);
    return this.prisma.storeCategory.findMany({
      where: {
        schoolId,
        active: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async publicStoreProducts(schoolId: string, search?: string | null, categoryId?: string | null) {
    await assertStoreAvailable(this.prisma, this.caller, schoolId);
    const rows = await this.prisma.storeProduct.findMany({
      where: {
        schoolId,
        ...visibleProductWhere,
        ...(categoryId ? { categoryId } : {}),
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { description: { contains: search, mode: 'insensitive' } },
                    { variants: { some: { label: { contains: search, mode: 'insensitive' } } } },
                  ],
                },
              ],
            }
          : {}),
      },
      include: productInclude,
      orderBy: { name: 'asc' },
    });
    const now = new Date();
    return Promise.all(rows.map(async (p) => ({ ...(await withPhotoLink(this.photos, p)), ...catalogFlags(p, now) })));
  }

  async publicStoreProduct(id: string) {
    const p = await this.prisma.storeProduct.findFirst({
      where: {
        id,
        ...visibleProductWhere,
      },
      include: productInclude,
    });
    if (!p) return null;
    await assertStoreAvailable(this.prisma, this.caller, p.schoolId);
    return { ...(await withPhotoLink(this.photos, p)), ...catalogFlags(p) };
  }
}
