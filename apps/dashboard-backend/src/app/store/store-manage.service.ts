import { apiError } from '@/auth/errors';
import { $Enums, Prisma } from '@generated/prisma';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  Scope,
} from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { personName, STORE_TEMPLATE, templateKey } from '@/shared';
import { notifyStoreReopened } from '../notifications/store-notifications';
import { PrismaService } from '../prisma.service';
import { PushService } from '../push/push.service';
import { localMidnight, schoolLocalTime, utcDate } from '../home/home-time';
import { RESERVED_SLUGS, SchoolsService } from '../schools/schools.service';
import { ChangeStoreStatusInput } from './dto/change-store-status.input';
import { UpdateStoreSettingsInput } from './dto/update-store-settings.input';
import {
  assertCanOperate,
  effectiveStoreStatus,
  isStoreAdmin,
  OPEN_ORDER_STATUSES,
  STORE_ADMINS_ONLY_SWITCH,
  STORE_ADMINS_ONLY_TEMPLATE,
  StoreCaller,
} from './store-access';
import {
  defaultStoreName,
  listInSpanish,
  MISSING_DELIVERY,
  MISSING_LINK,
  MISSING_PAYMENT,
  MISSING_PRODUCT,
  normalizeSlug,
  REOPEN_DATE_PAST,
  SLUG_INVALID,
  SLUG_PATTERN,
  SLUG_TAKEN,
  STORE_OFF,
} from './store-settings';
import { schoolStoreRange } from './store-summary';
import { visibleProductWhere } from './store-visibility';

/** FR-STO-001.1 / .2: which schools of the organization have a store, and switching it on or off. */
@Injectable({ scope: Scope.REQUEST })
export class StoreManageService {
  private readonly log = new Logger(StoreManageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly schoolsService: SchoolsService,
    @Inject(REQUEST) private readonly request: Request,
    @Optional() private readonly push?: PushService,
  ) {}

  private get caller(): StoreCaller {
    return this.request.user as StoreCaller;
  }

  /** BR-STO-001.8: the caller administers the store, or manages this school (403). */
  private operate(schoolId: string) {
    return assertCanOperate(this.prisma, this.caller, schoolId);
  }

  private get orgId(): string {
    const id = (this.request.user as StoreCaller | undefined)?.organizationId;
    if (!id) throw new ForbiddenException('Organización requerida.');
    return id;
  }

  private async ensureSchoolInOrg(schoolId: string) {
    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organizationId: this.orgId },
      select: {
        id: true,
        name: true,
        shortName: true,
        slug: true,
        timezone: true,
        currencyCode: true,
        storeSettings: true,
      },
    });
    if (!school) throw new ForbiddenException(apiError('store.schoolDenied'));
    return school;
  }

  async listSchools() {
    const schools = await this.prisma.school.findMany({
      where: {
        organizationId: this.orgId,
        // Managers only see the schools they manage (FR-STO-001.8).
        ...(isStoreAdmin(this.caller) ? {} : { storeManagers: { some: { userId: this.caller.userId } } }),
      },
      select: {
        id: true,
        name: true,
        shortName: true,
        logo: true,
        slug: true,
        timezone: true,
        storeSettings: { select: { status: true, reopensAt: true } },
        storeManagers: {
          orderBy: { createdAt: 'asc' },
          select: { user: { select: { name: true, firstName: true, lastName: true } } },
        },
      },
      orderBy: { name: 'asc' },
    });
    const schoolIds = schools.map((s) => s.id);
    const now = new Date();
    // STO-001-S13: each school's own month, the one Resumen counts.
    const monthOr = schools.map((s) => ({
      schoolId: s.id,
      createdAt: { gte: schoolStoreRange(now, s.timezone).monthStart },
    }));
    const [month, open] = await Promise.all([
      this.prisma.storeOrder.groupBy({
        by: ['schoolId'],
        where: { OR: monthOr, status: { not: 'CANCELLED' } },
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
      schools.map(async (s) => {
        const status = effectiveStoreStatus(s.storeSettings, now);
        return {
          schoolId: s.id,
          name: s.name,
          shortName: s.shortName,
          logoUrl: s.logo?.trim() ? await this.schoolsService.getLogoUrl(s.logo) : null,
          slug: s.slug,
          status,
          reopensAt: status === 'PAUSED' ? (s.storeSettings?.reopensAt ?? null) : null,
          ordersThisMonth: monthBySchool.get(s.id) ?? 0,
          openOrders: openBySchool.get(s.id) ?? 0,
          managers: s.storeManagers.map((m) => personName(m.user)),
        };
      }),
    );
  }

  /**
   * On: a store that is OFF becomes DRAFT, one already on stays as it is. Off: OFF. Products,
   * categories and orders are never touched, so switching on again brings them back (BR-STO-001.7).
   */
  async setEnabled(schoolId: string, enabled: boolean) {
    const school = await this.ensureSchoolInOrg(schoolId);
    // BR-STO-001.1: only the administration turns a store on or off.
    if (!isStoreAdmin(this.caller)) throw new ForbiddenException(STORE_ADMINS_ONLY_SWITCH);
    const current = effectiveStoreStatus(school.storeSettings);
    if (enabled) {
      if (current !== 'OFF') return { schoolId, status: current };
      await this.prisma.storeSettings.upsert({
        where: { schoolId },
        create: { schoolId, status: 'DRAFT', name: defaultStoreName(school) },
        update: {
          status: 'DRAFT',
          pauseMessage: null,
          reopensAt: null,
          ...(school.storeSettings?.name?.trim() ? {} : { name: defaultStoreName(school) }),
        },
      });
      return { schoolId, status: 'DRAFT' as $Enums.StoreStatus };
    }
    if (current === 'OFF') return { schoolId, status: current };
    await this.prisma.storeSettings.update({
      where: { schoolId },
      data: { status: 'OFF', pauseMessage: null, reopensAt: null },
    });
    return { schoolId, status: 'OFF' as $Enums.StoreStatus };
  }

  /**
   * FR-STO-001.14 / BR .20: adds the starter template's products, hidden, with price 0 and 0 units per size.
   * Names are matched trimmed and ignoring case and accents: a product the store already has (in any category,
   * hidden or not) is skipped and left untouched, an existing category is reused as it is. One transaction.
   */
  async applyTemplate(schoolId: string): Promise<{ created: number; skipped: number }> {
    const inOrg = await this.prisma.school.count({ where: { id: schoolId, organizationId: this.orgId } });
    if (!inOrg) throw new NotFoundException(apiError('store.schoolDenied'));
    if (!isStoreAdmin(this.caller)) throw new ForbiddenException(STORE_ADMINS_ONLY_TEMPLATE);
    return this.prisma.$transaction(async (tx) => {
      const categories = await tx.storeCategory.findMany({
        where: { schoolId },
        select: { id: true, name: true, sortOrder: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      const existing = await tx.storeProduct.findMany({ where: { schoolId }, select: { name: true } });
      const have = new Set(existing.map((p) => templateKey(p.name)));
      const categoryIds = new Map<string, string>();
      for (const c of categories) if (!categoryIds.has(templateKey(c.name))) categoryIds.set(templateKey(c.name), c.id);
      let nextOrder = categories.reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
      let created = 0;
      let skipped = 0;
      for (const category of STORE_TEMPLATE) {
        let categoryId = categoryIds.get(templateKey(category.name));
        for (const product of category.products) {
          if (have.has(templateKey(product.name))) {
            skipped++;
            continue;
          }
          if (!categoryId) {
            categoryId = (
              await tx.storeCategory.create({
                data: { schoolId, name: category.name, sortOrder: nextOrder++ },
                select: { id: true },
              })
            ).id;
            categoryIds.set(templateKey(category.name), categoryId);
          }
          await tx.storeProduct.create({
            data: {
              schoolId,
              categoryId,
              name: product.name,
              price: new Prisma.Decimal(0),
              active: false,
              variants: { create: product.sizes.map((label, i) => ({ label, stock: 0, sortOrder: i })) },
            },
          });
          have.add(templateKey(product.name));
          created++;
        }
      }
      return { created, skipped };
    });
  }

  /** FR-STO-001.5 / .7: the store's settings, with what BR-STO-001.5 still asks before it can open. */
  async getSettings(schoolId: string) {
    await this.operate(schoolId);
    const school = await this.ensureSchoolInOrg(schoolId);
    return this.view(school);
  }

  private async view(school: Awaited<ReturnType<StoreManageService['ensureSchoolInOrg']>>) {
    const settings = school.storeSettings;
    const status = effectiveStoreStatus(settings);
    const paused = status === 'PAUSED';
    return {
      schoolId: school.id,
      schoolName: school.name,
      status,
      name: settings?.name?.trim() ? settings.name : defaultStoreName(school),
      description: settings?.description ?? null,
      slug: school.slug,
      currencyCode: school.currencyCode ?? null,
      pickupEnabled: settings?.pickupEnabled ?? true,
      classroomDeliveryEnabled: settings?.classroomDeliveryEnabled ?? false,
      pickupLocation: settings?.pickupLocation ?? null,
      pickupHours: settings?.pickupHours ?? null,
      cardEnabled: settings?.cardEnabled ?? true,
      chargeToAccountEnabled: settings?.chargeToAccountEnabled ?? false,
      notifyManagers: settings?.notifyManagers ?? true,
      useSchoolBranding: settings?.useSchoolBranding ?? true,
      pauseMessage: paused ? (settings?.pauseMessage ?? null) : null,
      reopensAt: paused ? (settings?.reopensAt ?? null) : null,
      openedAt: settings?.openedAt ?? null,
      missing: await this.missingToOpen(school),
    };
  }

  /** BR-STO-001.5: a link, a visible product with stock, a delivery method (pickup or classroom) and a payment method. */
  private async missingToOpen(school: {
    id: string;
    slug: string | null;
    storeSettings: {
      pickupEnabled: boolean;
      classroomDeliveryEnabled: boolean;
      cardEnabled: boolean;
      chargeToAccountEnabled: boolean;
    } | null;
  }): Promise<string[]> {
    const missing: string[] = [];
    if (!school.slug) missing.push(MISSING_LINK);
    const visible = await this.prisma.storeProduct.count({
      where: {
        schoolId: school.id,
        ...visibleProductWhere,
        variants: { some: { stock: { gt: 0 } } },
      },
    });
    if (visible === 0) missing.push(MISSING_PRODUCT);
    // S08: a delivery method is pickup or classroom.
    if (!(school.storeSettings?.pickupEnabled ?? true) && !school.storeSettings?.classroomDeliveryEnabled) {
      missing.push(MISSING_DELIVERY);
    }
    // S09: card or the family account is a payment method.
    if (!(school.storeSettings?.cardEnabled ?? true) && !school.storeSettings?.chargeToAccountEnabled) {
      missing.push(MISSING_PAYMENT);
    }
    return missing;
  }

  /** BR-STO-001.4: is `slug` a link this school may take? Its own current link counts as available. */
  async slugAvailability(schoolId: string, slug: string) {
    await this.operate(schoolId);
    const school = await this.ensureSchoolInOrg(schoolId);
    return this.checkSlug(school.id, slug);
  }

  private async checkSlug(
    schoolId: string,
    raw: string,
  ): Promise<{ available: boolean; reason?: 'INVALID' | 'TAKEN' }> {
    const slug = normalizeSlug(raw);
    if (!SLUG_PATTERN.test(slug)) return { available: false, reason: 'INVALID' };
    if (RESERVED_SLUGS.has(slug)) return { available: false, reason: 'TAKEN' };
    const taken = await this.prisma.school.findFirst({
      where: { slug, NOT: { id: schoolId } },
      select: { id: true },
    });
    return taken ? { available: false, reason: 'TAKEN' } : { available: true };
  }

  /** FR-STO-001.5 / .7: saves the name, description, pickup and link. Only a store that is on has settings. */
  async updateSettings(schoolId: string, input: UpdateStoreSettingsInput) {
    await this.operate(schoolId);
    const school = await this.ensureSchoolInOrg(schoolId);
    if (!school.storeSettings || school.storeSettings.status === 'OFF') {
      throw new ConflictException(STORE_OFF);
    }
    const data: Prisma.StoreSettingsUpdateInput = this.expiredPauseReset(school.storeSettings);
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new BadRequestException('Escribe el nombre de la tienda.');
      data.name = name;
    }
    if (input.description !== undefined) data.description = input.description.trim() || null;
    if (input.pickupLocation !== undefined) data.pickupLocation = input.pickupLocation.trim() || null;
    if (input.pickupHours !== undefined) data.pickupHours = input.pickupHours.trim() || null;
    if (input.notifyManagers !== undefined) data.notifyManagers = input.notifyManagers;
    if (input.useSchoolBranding !== undefined) data.useSchoolBranding = input.useSchoolBranding;
    if (input.cardEnabled !== undefined) data.cardEnabled = input.cardEnabled;
    if (input.chargeToAccountEnabled !== undefined) data.chargeToAccountEnabled = input.chargeToAccountEnabled;
    if (input.pickupEnabled !== undefined) data.pickupEnabled = input.pickupEnabled;
    if (input.classroomDeliveryEnabled !== undefined) data.classroomDeliveryEnabled = input.classroomDeliveryEnabled;

    let slug: string | undefined;
    if (input.slug !== undefined) {
      slug = normalizeSlug(input.slug);
      if (slug !== school.slug) {
        const check = await this.checkSlug(school.id, slug);
        if (check.reason === 'INVALID') throw new BadRequestException(SLUG_INVALID);
        if (check.reason === 'TAKEN') throw new ConflictException(SLUG_TAKEN);
      }
    }
    try {
      if (slug !== undefined && slug !== school.slug) {
        await this.prisma.school.update({ where: { id: school.id }, data: { slug } });
      }
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException(SLUG_TAKEN);
      throw e;
    }
    const storeSettings = await this.prisma.storeSettings.update({ where: { schoolId }, data });
    return this.view({ ...school, slug: slug ?? school.slug, storeSettings });
  }

  /** BR-STO-001.6: a pause that already ended is stored as OPEN with the next write. */
  private expiredPauseReset(settings: { status: $Enums.StoreStatus; reopensAt: Date | null }) {
    return settings.status === 'PAUSED' && effectiveStoreStatus(settings) === 'OPEN'
      ? { status: 'OPEN' as const, pauseMessage: null, reopensAt: null }
      : {};
  }

  /**
   * BR-STO-001.1 / .5 / .6: DRAFT to OPEN (when the store has what it needs), OPEN to PAUSED (with a message and
   * an optional return day) and PAUSED to OPEN. Pausing always keeps open orders in this slice.
   */
  async changeStatus(schoolId: string, input: ChangeStoreStatusInput) {
    await this.operate(schoolId);
    const school = await this.ensureSchoolInOrg(schoolId);
    const target = input.status;
    const current = effectiveStoreStatus(school.storeSettings);
    const allowed =
      (current === 'DRAFT' && target === 'OPEN') ||
      (current === 'OPEN' && target === 'PAUSED') ||
      (current === 'PAUSED' && target === 'OPEN');
    if (!allowed) throw new ConflictException(apiError('store.transitionDenied'));

    if (target === 'PAUSED') {
      const message = input.pauseMessage?.trim() ?? '';
      if (!message) throw new BadRequestException('Escribe un mensaje para las familias.');
      if (message.length > 280) throw new BadRequestException('El mensaje admite hasta 280 caracteres.');
      let reopensAt: Date | null = null;
      if (input.reopensAt) {
        const today = schoolLocalTime(new Date(), school.timezone).date;
        const valid = !Number.isNaN(utcDate(input.reopensAt).getTime());
        if (!valid || input.reopensAt <= today) {
          throw new BadRequestException(REOPEN_DATE_PAST);
        }
        reopensAt = localMidnight(input.reopensAt, school.timezone);
      }
      await this.prisma.storeSettings.update({
        where: { schoolId },
        data: { status: 'PAUSED', pauseMessage: message, reopensAt },
      });
      return { schoolId, status: 'PAUSED' as $Enums.StoreStatus, reopensAt };
    }

    if (current === 'DRAFT') {
      const missing = await this.missingToOpen(school);
      if (missing.length > 0) throw new ConflictException(`Para abrir la tienda falta: ${listInSpanish(missing)}`);
    }
    await this.prisma.storeSettings.update({
      where: { schoolId },
      data: {
        status: 'OPEN',
        pauseMessage: null,
        reopensAt: null,
        ...(school.storeSettings?.openedAt ? {} : { openedAt: new Date() }),
      },
    });
    // BR .6 (STO-001-S07): a resumed store tells its subscribers. Never fails the resume.
    if (current === 'PAUSED') {
      try {
        await notifyStoreReopened(this.prisma as never, schoolId, { push: this.push });
      } catch (error) {
        this.log.error(`School ${schoolId}: reopen notice failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      }
    }
    return { schoolId, status: 'OPEN' as $Enums.StoreStatus, reopensAt: null };
  }
}
