import { apiError } from '@/auth/errors';
import { Prisma } from '@generated/prisma';
import { ConflictException, ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { personName } from '@/shared';
import { PrismaService } from '../prisma.service';
import { assertCanOperate, effectiveStoreStatus, isStoreAdmin, OPEN_ORDER_STATUSES, StoreCaller } from './store-access';
import { formatOrderNumber, NEW_STATUSES, orderActions } from './store-orders';
import { STORE_OFF } from './store-settings';
import { visibleProductWhere } from './store-visibility';
import {
  BEST_SELLER_ROWS,
  LOW_STOCK_MAX,
  OLDEST_OPEN_ROWS,
  rankLowStock,
  schoolStoreRange,
} from './store-summary';

type OwedRow = { owed: Prisma.Decimal | number | string | null; orders: number | bigint };
type BestSellerRow = { productId: string; productName: string; units: number | bigint; amount: Prisma.Decimal | number | string };

/** STO-001-S13 FR .9: the Resumen of one store, in one request of a few indexed queries. */
@Injectable({ scope: Scope.REQUEST })
export class StoreSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get caller(): StoreCaller {
    return this.request.user as StoreCaller;
  }

  async summary(schoolId: string) {
    // BR .8: 403 for another organization's school and for a manager of another school.
    await assertCanOperate(this.prisma, this.caller, schoolId);
    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organizationId: this.caller.organizationId ?? '' },
      select: { id: true, name: true, timezone: true, currencyCode: true, storeSettings: true },
    });
    if (!school) throw new ForbiddenException(apiError('store.schoolDenied'));
    const now = new Date();
    const status = effectiveStoreStatus(school.storeSettings, now);
    if (status === 'OFF') throw new ConflictException(STORE_OFF);

    const { monthStart, todayStart, yesterdayStart } = schoolStoreRange(now, school.timezone);
    const monthOrders: Prisma.StoreOrderWhereInput = {
      schoolId,
      createdAt: { gte: monthStart },
      status: { not: 'CANCELLED' },
    };

    const [byStatus, readyClassroom, newSinceYesterday, deliveredToday, sales, salesPaid, oldest, lowRows, best, owed] = await Promise.all([
      this.prisma.storeOrder.groupBy({
        by: ['status'],
        where: { schoolId, status: { in: OPEN_ORDER_STATUSES } },
        _count: { _all: true },
      }),
      this.prisma.storeOrder.count({ where: { schoolId, status: 'READY', deliveryMethod: 'CLASSROOM' } }),
      this.prisma.storeOrder.count({
        where: { schoolId, status: { in: NEW_STATUSES }, createdAt: { gte: yesterdayStart } },
      }),
      this.prisma.storeOrder.count({ where: { schoolId, status: 'DELIVERED', deliveredAt: { gte: todayStart } } }),
      this.prisma.storeOrder.aggregate({ where: monthOrders, _sum: { total: true }, _count: { _all: true } }),
      this.prisma.storeOrder.count({ where: { ...monthOrders, paymentStatus: 'PAID' } }),
      this.prisma.storeOrder.findMany({
        where: { schoolId, status: { in: OPEN_ORDER_STATUSES } },
        orderBy: [{ createdAt: 'asc' }, { number: 'asc' }],
        take: OLDEST_OPEN_ROWS,
        select: {
          id: true,
          number: true,
          total: true,
          status: true,
          paymentStatus: true,
          createdAt: true,
          deliveredAt: true,
          user: { select: { id: true, name: true, firstName: true, lastName: true } },
        },
      }),
      // BR .18, for products a buyer can see (the rule `missingToOpen` uses).
      this.prisma.storeProductVariant.findMany({
        where: {
          stock: { gte: 0, lte: LOW_STOCK_MAX },
          product: {
            schoolId,
            ...visibleProductWhere,
          },
        },
        select: { label: true, stock: true, product: { select: { id: true, name: true } } },
      }),
      this.bestSellers(schoolId, monthStart),
      isStoreAdmin(this.caller) ? this.owed(schoolId) : Promise.resolve(null),
    ]);

    const count = (...wanted: string[]) =>
      byStatus.filter((r) => wanted.includes(r.status)).reduce((sum, r) => sum + r._count._all, 0);
    const low = rankLowStock(
      lowRows.map((v) => ({
        productId: v.product.id,
        productName: v.product.name,
        variantLabel: v.label,
        stock: v.stock,
      })),
    );

    return {
      schoolId,
      schoolName: school.name,
      status,
      currencyCode: school.currencyCode ?? null,
      tiles: {
        toPrepare: count(...NEW_STATUSES, 'PROCESSING'),
        newSinceYesterday,
        ready: count('READY'),
        readyClassroom,
        deliveredToday,
        salesTotal: Number(sales._sum.total ?? 0),
        salesOrders: sales._count._all,
        salesPaid,
        owed,
      },
      familyAccountEnabled: school.storeSettings?.chargeToAccountEnabled ?? false,
      oldestOpen: oldest.map((o) => ({
        id: o.id,
        number: o.number,
        numberLabel: formatOrderNumber(o.number),
        buyer: { id: o.user.id, name: personName(o.user) },
        total: Number(o.total),
        status: o.status,
        paymentStatus: o.paymentStatus,
        createdAt: o.createdAt,
        actions: orderActions(o, now, school.timezone),
      })),
      lowStock: low.rows,
      lowStockMore: low.more,
      bestSellers: best,
    };
  }

  /**
   * STO-001-S19 FR .9: what families still owe on this school's store-order charges that aren't cancelled
   * (netAmount - paidAmount) and how many of them have something left. Raw SQL: Prisma can't subtract columns.
   */
  private async owed(schoolId: string) {
    const [row] = await this.prisma.$queryRaw<OwedRow[]>`
      SELECT COALESCE(SUM(c."netAmount" - c."paidAmount"), 0) AS "owed", COUNT(*)::int AS "orders"
      FROM "charges" c
      WHERE c."schoolId" = ${schoolId} AND c."source" = 'STORE_ORDER' AND c."cancelledAt" IS NULL
        AND c."netAmount" > c."paidAmount"`;
    return { total: Number(row?.owed ?? 0), orders: Number(row?.orders ?? 0) };
  }

  /** Top products by units this month in orders that aren't cancelled. Raw SQL: `groupBy` can't multiply. */
  private async bestSellers(schoolId: string, monthStart: Date) {
    const rows = await this.prisma.$queryRaw<BestSellerRow[]>`
      SELECT i."productId" AS "productId", p."name" AS "productName",
             SUM(i."quantity")::int AS "units", SUM(i."quantity" * i."unitPrice") AS "amount"
      FROM "store_order_items" i
      JOIN "store_orders" o ON o."id" = i."orderId"
      JOIN "store_products" p ON p."id" = i."productId"
      WHERE o."schoolId" = ${schoolId} AND o."createdAt" >= ${monthStart} AND o."status" <> 'CANCELLED'
      GROUP BY i."productId", p."name"
      ORDER BY "units" DESC, "amount" DESC, p."name" ASC
      LIMIT ${BEST_SELLER_ROWS}`;
    return rows.map((r) => ({
      productId: r.productId,
      productName: r.productName,
      units: Number(r.units),
      amount: Number(r.amount),
    }));
  }
}
