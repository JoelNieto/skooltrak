import { apiError, ErrorKey, ErrorParams, errorText, requestLanguage } from '@/auth/errors';
import type { LanguageRequest } from '@/auth/errors';
import { $Enums, Prisma } from '@generated/prisma';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, Scope, ServiceUnavailableException } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Inject } from '@nestjs/common';
import { Request } from 'express';
import { personName } from '@/shared';
import { schoolLocalTime } from '../home/home-time';
import {
  notifyStoreOrderCancelled,
  notifyStoreOrderCancelledByBuyer,
  notifyStoreOrderNew,
  notifyStoreOrderReady,
  notifyStoreTicketsReady,
  notifyStoreTicketsVoided,
} from '../notifications/store-notifications';
import { cancelChargeOfOrder, CHARGE_CANCEL_REASON_BUYER, createStoreCharge } from '../finance/store-charges';
import { StoreChargesService } from '../finance/store-charges.service';
import { PrismaService } from '../prisma.service';
import { PushService } from '../push/push.service';
import { AddToCartInput } from './dto/add-to-cart.input';
import { CheckoutStoreInput } from './dto/checkout-store.input';
import { CreateStoreCategoryInput } from './dto/create-store-category.input';
import { CreateStoreProductInput } from './dto/create-store-product.input';
import { ProcessStorePaymentInput } from './dto/process-store-payment.input';
import { UpdateCartItemInput } from './dto/update-cart-item.input';
import { UpdateStoreCategoryInput } from './dto/update-store-category.input';
import { UpdateStoreOrderStatusInput } from './dto/update-store-order-status.input';
import { UpdateStoreProductInput } from './dto/update-store-product.input';
import {
  assertCanBuy,
  assertCanOperate,
  assertStoreAvailable,
  isGuardianCaller,
  OPEN_ORDER_STATUSES,
  paymentMethodsFor,
  StoreCaller,
} from './store-access';
import { PHOTO_KEY_PREFIX, PHOTO_STORAGE_UNAVAILABLE, StoreProductPhotoStorage } from './store-product-photo-storage';
import { checkPhoto, UploadedPhoto, withPhotoLink } from './store-product-photo';
import { schoolStoreRange } from './store-summary';
import {
  BOARD_STAGES,
  BoardStage,
  formatOrderNumber,
  moveStock,
  newPickupCode,
  orderActions,
  parseOrderNumberQuery,
  resolveBuyerCancel,
  resolveTransition,
  stageWhere,
} from './store-orders';
import {
  assertBuyerFor,
  buyableChildren,
  canBuyForSelf,
  childDeliveryMethods,
  selfDeliveryMethods,
} from './store-child';
import { isBuyable, visibleProductWhere } from './store-visibility';
import {
  assertEventOpen,
  checkDigitalShape,
  DIGITAL_TYPE_LOCKED,
  isDigital,
  issueTickets,
  ticketEventAt,
} from './store-digital';
import { errorSummary } from '../error-summary';
import { randomUUID } from 'node:crypto';
import { requireText } from '@/auth/pick-fields';

const variantOrder = { sortOrder: 'asc' as const };

const productInclude = {
  category: true,
  variants: { orderBy: variantOrder },
} as const;

const cartInclude = {
  variant: {
    include: {
      product: { include: productInclude },
    },
  },
  student: { select: { id: true, firstName: true } },
} as const;

/** STO-001-S16: the family's note for the store (new checkouts only). */
const NOTE_MAX = 300;

const PRICE_FIRST = 'Pon un precio antes de mostrar el producto.';
const NAME_REQUIRED = 'Escribe el nombre del producto.';

/** Why the family account can't be used, as an error key: said as a refusal, or as data at checkout. */
type Reason = { key: ErrorKey; params?: ErrorParams };

/** BR .13: nobody can deliver to this child, or (`null`) to the caller. */
const noDelivery = (child: { firstName: string } | null | undefined) =>
  child ? apiError('store.noDeliveryFor', { name: child.firstName }) : apiError('store.noDeliveryForMe');

type SizeInput = { id?: string; label: string; stock?: number; stockDelta?: number; sortOrder?: number };
type CheckedSize = Omit<SizeInput, 'sortOrder'> & { sortOrder: number };

/**
 * STO-001-S14: the shape rules of a size list, before anything is written: at least one size, a label on each,
 * labels unique per product ignoring case and surrounding spaces, and stock sent the right way (a delta for an
 * existing size, a starting amount for a new one). Returns the sizes with trimmed labels and a `sortOrder`.
 */
function checkSizes(sizes: SizeInput[]): CheckedSize[] {
  if (sizes.length < 1) throw new BadRequestException('Agrega al menos una talla.');
  const seen = new Set<string>();
  return sizes.map((v, i) => {
    const label = v.label.trim();
    if (!label) throw new BadRequestException('Escribe el nombre de cada talla.');
    const key = label.toLowerCase();
    if (seen.has(key)) throw new BadRequestException(`Ya existe la talla ${label}.`);
    seen.add(key);
    if (v.id && v.stock !== undefined) {
      throw new BadRequestException(`La talla ${label} ya existe: envía el cambio de stock (stockDelta), no el total.`);
    }
    if (!v.id && v.stockDelta !== undefined) {
      throw new BadRequestException(`La talla ${label} es nueva: envía su stock inicial (stock), no un cambio.`);
    }
    return { ...v, label, sortOrder: v.sortOrder ?? i };
  });
}

const PERSON = { select: { id: true, name: true, firstName: true, lastName: true } } as const;

const orderInclude = {
  items: {
    include: {
      product: { include: productInclude },
      variant: true,
      tickets: { select: { id: true, code: true, voidedAt: true }, orderBy: { code: 'asc' as const } },
    },
  },
  user: PERSON,
  student: { select: { id: true, firstName: true, fatherName: true } },
  deliveredBy: PERSON,
  cancelledBy: PERSON,
  // STO-001-S20: what was paid on the family-account charge, for the cancel dialog's refund line (managers only).
  charge: { select: { paidAmount: true } },
  school: {
    select: {
      timezone: true,
      currencyCode: true,
      storeSettings: { select: { pickupEnabled: true, pickupLocation: true, pickupHours: true } },
    },
  },
} as const;

/** Orders per page of a board column (FRD §8). */
export const BOARD_PAGE_SIZE = 50;
/** The most orders `q` looks through when it matches by buyer name (accents are folded in memory). */
const SEARCH_CANDIDATES = 2000;

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** FR .10: a board `q` hits the order number, the buyer's name or the child's name (shared with the classroom list, S18). */
function matchesBoardQuery(
  o: { number: number; user: Parameters<typeof personName>[0]; student: { firstName: string; fatherName: string } | null },
  wanted: number | null,
  needle: string,
): boolean {
  return (
    (wanted !== null && o.number === wanted) ||
    fold(personName(o.user)).includes(needle) ||
    (!!o.student && fold(`${o.student.firstName} ${o.student.fatherName}`).includes(needle))
  );
}

export type BoardOrder = {
  id: string;
  number: number;
  numberLabel: string;
  buyer: { id: string; name: string };
  /** The child the order is for, with the group snapshot (BR .13); null when there is none. */
  child: { id: string; firstName: string; lastName: string } | null;
  classGroupName: string | null;
  deliveryMethod: $Enums.StoreDeliveryMethod;
  /** No child and the buyer isn't a guardian in the organization: a teacher's or staff member's own purchase. */
  forSelf: boolean;
  itemCount: number;
  total: Prisma.Decimal;
  status: $Enums.StoreOrderStatus;
  paymentStatus: $Enums.StorePaymentStatus;
  createdAt: Date;
  readyAt: Date | null;
  deliveredAt: Date | null;
};

@Injectable({ scope: Scope.REQUEST })
export class StoreService {
  private readonly logger = new Logger(StoreService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
    @Optional() private readonly push?: PushService,
    @Optional() private readonly photos?: StoreProductPhotoStorage,
    @Optional() private readonly finance?: StoreChargesService,
  ) {}

  /** STO-001-S15: every product read goes through the one photo-link rule. */
  private withPhoto<T extends { imageUrl: string | null; imageKey?: string | null }>(product: T) {
    return withPhotoLink(this.photos, product);
  }

  /** A cart line with the photo link of its product. */
  private async cartLine<T extends { variant: { product: { imageUrl: string | null; imageKey?: string | null } } }>(
    line: T,
  ) {
    if (!line.variant?.product) return line;
    return { ...line, variant: { ...line.variant, product: await this.withPhoto(line.variant.product) } };
  }

  /** STO-001-S03 BR .8: admins, or a manager of that school; 403 otherwise. */
  private operate(schoolId: string) {
    return assertCanOperate(this.prisma, this.ctx, schoolId);
  }

  private get ctx() {
    return this.request.user as StoreCaller & {
      organizationId: string | null;
      userId: string;
    };
  }

  /** BR-STO-001.2: 404 for a store families can't see, 409 for writes to a paused one. */
  private assertAvailable(schoolId: string, write = false) {
    return assertStoreAvailable(this.prisma, this.ctx, schoolId, { write });
  }

  private get orgId(): string {
    const id = this.ctx.organizationId;
    if (!id) {
      throw new ForbiddenException(apiError('store.organizationRequired'));
    }
    return id;
  }

  private async ensureProductInOrg(productId: string) {
    const product = await this.prisma.storeProduct.findFirst({
      where: {
        id: productId,
        school: { organizationId: this.orgId },
      },
      include: productInclude,
    });
    if (!product) {
      throw new NotFoundException(apiError('store.productNotFound'));
    }
    return product;
  }

  // --- Categories (admin) ---
  async createCategory(input: CreateStoreCategoryInput) {
    await this.operate(input.schoolId);
    return this.prisma.storeCategory.create({
      data: {
        schoolId: input.schoolId,
        name: input.name,
        description: input.description ?? null,
        sortOrder: input.sortOrder ?? 0,
      },
    });
  }

  async updateCategory(input: UpdateStoreCategoryInput) {
    const existing = await this.prisma.storeCategory.findFirst({
      where: {
        id: input.id,
        school: { organizationId: this.orgId },
      },
    });
    if (!existing) throw new NotFoundException('Categoría no encontrada.');
    await this.operate(existing.schoolId);
    return this.prisma.storeCategory.update({
      where: { id: input.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
    });
  }

  async deleteCategory(id: string) {
    const existing = await this.prisma.storeCategory.findFirst({
      where: { id, school: { organizationId: this.orgId } },
    });
    if (!existing) throw new NotFoundException('Categoría no encontrada.');
    await this.operate(existing.schoolId);
    await this.prisma.storeCategory.delete({ where: { id } });
    return true;
  }

  async storeCategories(schoolId: string) {
    await this.assertAvailable(schoolId);
    return this.prisma.storeCategory.findMany({
      where: {
        schoolId,
        school: { organizationId: this.orgId },
        active: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async storeCategoriesAdmin(schoolId: string) {
    await this.operate(schoolId);
    return this.prisma.storeCategory.findMany({
      where: {
        schoolId,
        school: { organizationId: this.orgId },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  // --- Products ---
  async storeProducts(schoolId: string, search?: string | null, categoryId?: string | null) {
    await this.assertAvailable(schoolId);
    const rows = await this.prisma.storeProduct.findMany({
      where: {
        schoolId,
        school: { organizationId: this.orgId },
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
    return Promise.all(rows.map((p) => this.withPhoto(p)));
  }

  async storeProduct(id: string) {
    const p = await this.prisma.storeProduct.findFirst({
      where: {
        id,
        school: { organizationId: this.orgId },
        ...visibleProductWhere,
      },
      include: productInclude,
    });
    if (!p) return p;
    await this.assertAvailable(p.schoolId);
    return this.withPhoto(p);
  }

  async storeProductsAdmin(schoolId: string) {
    await this.operate(schoolId);
    const rows = await this.prisma.storeProduct.findMany({
      where: {
        schoolId,
        school: { organizationId: this.orgId },
      },
      include: { ...productInclude, _count: { select: { orderItems: true } } },
      orderBy: { name: 'asc' },
    });
    return Promise.all(
      rows.map(async ({ _count, ...product }) => ({
        ...(await this.withPhoto(product)),
        hasOrders: _count.orderItems > 0,
        visible: isBuyable(product),
      })),
    );
  }

  async createProduct(input: CreateStoreProductInput) {
    await this.operate(input.schoolId);
    if (input.categoryId) {
      const cat = await this.prisma.storeCategory.findFirst({
        where: { id: input.categoryId, schoolId: input.schoolId },
      });
      if (!cat) throw new ForbiddenException('Categoría inválida para esta escuela.');
    }
    if (!input.name.trim()) throw new BadRequestException(NAME_REQUIRED);
    const active = input.active ?? true;
    // BR .20: a product with no price can be saved hidden, never shown.
    if (active && !(input.price > 0)) throw new BadRequestException(PRICE_FIRST);
    const sizes = checkSizes(input.variants);
    // STO-001-S10 BR .17: a digital product has an event date and only the size Única.
    const fulfillment = input.fulfillment ?? 'PICKUP';
    const eventAt = checkDigitalShape(fulfillment, input.eventAt ? new Date(input.eventAt) : null, sizes);
    const created = await this.prisma.storeProduct.create({
      data: {
        schoolId: input.schoolId,
        categoryId: input.categoryId ?? null,
        name: input.name.trim(),
        description: input.description ?? null,
        price: new Prisma.Decimal(input.price),
        active,
        firstVisibleAt: active ? new Date() : null,
        fulfillment,
        eventAt,
        variants: {
          create: sizes.map((v) => ({ label: v.label, stock: v.stock ?? 0, sortOrder: v.sortOrder })),
        },
      },
      include: productInclude,
    });
    return this.withPhoto(created);
  }

  async updateProduct(input: UpdateStoreProductInput) {
    const existing = await this.prisma.storeProduct.findFirst({
      where: { id: input.id, school: { organizationId: this.orgId } },
      include: { variants: { orderBy: variantOrder } },
    });
    if (!existing) throw new NotFoundException(apiError('store.productNotFound'));
    await this.operate(existing.schoolId);
    if (input.name !== undefined && !input.name.trim()) throw new BadRequestException(NAME_REQUIRED);
    if (input.categoryId !== undefined && input.categoryId !== null) {
      const cat = await this.prisma.storeCategory.findFirst({
        where: { id: input.categoryId, schoolId: existing.schoolId },
      });
      if (!cat) throw new ForbiddenException('Categoría inválida.');
    }
    // BR .20: a product that is, or becomes, visible needs a price (the one sent, or the one it has).
    if (input.price !== undefined || input.active !== undefined) {
      const price = input.price !== undefined ? input.price : Number(existing.price);
      const active = input.active !== undefined ? input.active : existing.active;
      if (active && !(price > 0)) throw new BadRequestException(PRICE_FIRST);
    }
    const sizes = input.variants !== undefined ? checkSizes(input.variants) : null;
    // STO-001-S10 BR .17: the type can't change once the product has orders; a digital one keeps its date and Única.
    const fulfillment = input.fulfillment ?? existing.fulfillment;
    if (fulfillment !== existing.fulfillment && (await this.prisma.storeOrderItem.count({ where: { productId: input.id } })) > 0) {
      throw new ConflictException(DIGITAL_TYPE_LOCKED);
    }
    const eventAt = checkDigitalShape(
      fulfillment,
      input.eventAt !== undefined ? (input.eventAt ? new Date(input.eventAt) : null) : existing.eventAt,
      sizes ?? existing.variants,
    );

    // STO-001-S14: the product's fields and every size change are one transaction; a refused guard saves nothing.
    const updated = await this.prisma.$transaction(async (tx) => {
      if (sizes) await this.syncSizes(tx, input.id, sizes);
      return tx.storeProduct.update({
        where: { id: input.id },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.price !== undefined ? { price: new Prisma.Decimal(input.price) } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
          // BR .18: stamped the first time it becomes visible, never reset by hiding it again.
          ...(input.active === true && !existing.firstVisibleAt ? { firstVisibleAt: new Date() } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          fulfillment,
          eventAt,
        },
        include: productInclude,
      });
    });
    return this.withPhoto(updated);
  }

  /**
   * Applies the sizes of an edit inside the caller's transaction: removes the ones left out (409 if an open
   * order still needs one), moves stock of the existing ones by their delta with the `moveStock` guard, and
   * adds the new ones.
   */
  private async syncSizes(tx: Prisma.TransactionClient, productId: string, sizes: CheckedSize[]) {
    const current = await tx.storeProductVariant.findMany({ where: { productId } });
    const byId = new Map(current.map((v) => [v.id, v]));
    const keep = new Set<string>();
    for (const s of sizes) {
      if (!s.id) continue;
      if (!byId.has(s.id)) throw new ForbiddenException('Variante inválida.');
      keep.add(s.id);
    }

    const removed = current.filter((v) => !keep.has(v.id));
    if (removed.length) {
      const lines = await tx.storeOrderItem.findMany({
        where: { variantId: { in: removed.map((v) => v.id) }, order: { status: { in: OPEN_ORDER_STATUSES } } },
        select: { variantId: true, orderId: true },
      });
      for (const v of removed) {
        const open = new Set(lines.filter((l) => l.variantId === v.id).map((l) => l.orderId)).size;
        if (open > 0) {
          throw new ConflictException(
            `La talla ${v.label} está en ${open} pedidos abiertos; entrégalos o cancélalos antes de quitarla.`,
          );
        }
      }
      // Cart lines cascade; delivered and cancelled order lines keep `variantLabel` (variantId is set null).
      await tx.storeProductVariant.deleteMany({ where: { id: { in: removed.map((v) => v.id) }, productId } });
    }

    // Park renamed sizes on a throwaway label so two sizes can swap names without hitting the unique index.
    const renamed = sizes.filter((s) => s.id && byId.get(s.id)!.label !== s.label);
    for (const s of renamed) {
      await tx.storeProductVariant.updateMany({ where: { id: s.id, productId }, data: { label: `~${s.id}` } });
    }

    for (const s of sizes) {
      if (!s.id) continue;
      const delta = s.stockDelta ?? 0;
      const { count } = await tx.storeProductVariant.updateMany({
        where: { id: s.id, productId, ...(delta < 0 ? { stock: { gte: -delta } } : {}) },
        data: {
          label: s.label,
          sortOrder: s.sortOrder,
          ...(delta !== 0 ? { stock: { increment: delta } } : {}),
        },
      });
      if (count === 0) {
        const now = await tx.storeProductVariant.findFirst({ where: { id: s.id, productId } });
        if (!now) throw new ForbiddenException('Variante inválida.');
        throw new ConflictException(
          `La talla ${s.label} solo tiene ${now.stock} unidades; recarga para ver el inventario actual.`,
        );
      }
    }

    for (const s of sizes) {
      if (s.id) continue;
      await tx.storeProductVariant.create({
        data: { productId, label: s.label, stock: s.stock ?? 0, sortOrder: s.sortOrder },
      });
    }
  }

  /** STO-001-S14 FR .13: the editor's side panel. 403 for another school's product, 404 for an unknown one. */
  async productStats(id: string) {
    const product = await this.prisma.storeProduct.findFirst({
      where: { id, school: { organizationId: this.orgId } },
      select: {
        schoolId: true,
        school: { select: { timezone: true } },
        variants: { select: { stock: true } },
      },
    });
    if (!product) throw new NotFoundException(apiError('store.productNotFound'));
    await this.operate(product.schoolId);
    const { yearStart } = schoolStoreRange(new Date(), product.school.timezone);
    const [sold, open] = await Promise.all([
      this.prisma.storeOrderItem.aggregate({
        where: { productId: id, order: { createdAt: { gte: yearStart }, status: { not: 'CANCELLED' } } },
        _sum: { quantity: true },
      }),
      this.prisma.storeOrderItem.groupBy({
        by: ['variantId'],
        where: { productId: id, order: { status: { in: OPEN_ORDER_STATUSES } } },
        _sum: { quantity: true },
      }),
    ]);
    const openBySize: Record<string, number> = {};
    let inOpenOrders = 0;
    for (const row of open) {
      const units = row._sum.quantity ?? 0;
      inOpenOrders += units;
      if (row.variantId) openBySize[row.variantId] = units;
    }
    return {
      totalStock: product.variants.reduce((sum, v) => sum + v.stock, 0),
      soldThisYear: sold._sum.quantity ?? 0,
      inOpenOrders,
      openBySize,
    };
  }

  async deleteProduct(id: string) {
    const existing = await this.prisma.storeProduct.findFirst({
      where: { id, school: { organizationId: this.orgId } },
    });
    if (!existing) throw new NotFoundException(apiError('store.productNotFound'));
    await this.operate(existing.schoolId);
    const orders = await this.prisma.storeOrderItem.count({ where: { productId: id } });
    if (orders > 0) {
      throw new ConflictException('Este producto tiene pedidos; ocúltalo en lugar de borrarlo.');
    }
    await this.prisma.storeProduct.delete({ where: { id } });
    if (existing.imageKey) await this.photos?.remove(existing.imageKey);
    return true;
  }

  /**
   * STO-001-S15 FR .13: sets the product's one photo (replacing a previous photo or legacy link). 404 for an unknown
   * product, 403 outside the school's back office, 400 for a file that isn't a JPEG, PNG or WebP of at most 2 MB,
   * 503 with no storage. Stores the new object, sets the key, clears the legacy link, then removes the old object.
   */
  async uploadProductPhoto(id: string, file: UploadedPhoto | undefined) {
    const existing = await this.productOfOrg(id);
    await this.operate(existing.schoolId);
    const ext = checkPhoto(file);
    if (!this.photos) throw new ServiceUnavailableException(PHOTO_STORAGE_UNAVAILABLE);
    const key = `${PHOTO_KEY_PREFIX}${id}/${randomUUID()}.${ext}`;
    await this.photos.put(key, (file as UploadedPhoto).buffer, (file as UploadedPhoto).mimetype);
    const updated = await this.prisma.storeProduct.update({
      where: { id },
      data: { imageKey: key, imageUrl: null },
      include: productInclude,
    });
    if (existing.imageKey) await this.photos.remove(existing.imageKey);
    return this.withPhoto(updated);
  }

  /** STO-001-S15: clears the photo and the legacy link, and removes the object (best effort). */
  async removeProductPhoto(id: string) {
    const existing = await this.productOfOrg(id);
    await this.operate(existing.schoolId);
    const updated =
      existing.imageKey || existing.imageUrl
        ? await this.prisma.storeProduct.update({
            where: { id },
            data: { imageKey: null, imageUrl: null },
            include: productInclude,
          })
        : existing;
    if (existing.imageKey) await this.photos?.remove(existing.imageKey);
    return this.withPhoto(updated);
  }

  private async productOfOrg(id: string) {
    const product = await this.prisma.storeProduct.findFirst({
      where: { id, school: { organizationId: this.orgId } },
      include: productInclude,
    });
    if (!product) throw new NotFoundException(apiError('store.productNotFound'));
    return product;
  }

  // --- Cart ---
  async myCart(schoolId: string) {
    await this.assertAvailable(schoolId);
    const userId = this.ctx.userId;
    const lines = await this.prisma.storeCartItem.findMany({
      where: {
        userId,
        variant: { product: { schoolId } },
      },
      include: cartInclude,
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(lines.map((line) => this.cartLine(line)));
  }

  async addToCart(input: AddToCartInput) {
    assertCanBuy(this.ctx);
    const variant = await this.prisma.storeProductVariant.findFirst({
      where: {
        id: input.variantId,
        product: {
          school: { organizationId: this.orgId },
        },
      },
      include: { product: { include: productInclude } },
    });
    if (!variant) {
      throw new NotFoundException(apiError('store.sizeNotFound'));
    }
    if (!isBuyable(variant.product)) {
      throw new ConflictException(apiError('store.productUnavailable'));
    }
    await this.assertAvailable(variant.product.schoolId, true);
    // STO-001-S10 BR .17: no tickets for an event that has passed.
    assertEventOpen(variant.product);
    // BR .12: a guardian's line always has a child of theirs in this school; "Para mí" is for teachers and staff.
    const studentId = input.studentId ?? null;
    await assertBuyerFor(this.prisma, this.ctx, variant.product.schoolId, studentId);
    const userId = this.ctx.userId;
    const lines = await this.prisma.storeCartItem.findMany({
      where: { userId, variantId: variant.id },
      select: { id: true, quantity: true, studentId: true },
    });
    const existing = lines.find((l) => l.studentId === studentId);
    // Stock counts every one of the user's lines for the size, whoever they are for.
    const inCart = lines.reduce((sum, l) => sum + l.quantity, 0);
    if (inCart + input.quantity > variant.stock) {
      throw new ConflictException(apiError('store.stockShort', { item: `${variant.product.name} (${variant.label})` }));
    }
    const line = existing
      ? await this.prisma.storeCartItem.update({
          where: { id: existing.id },
          data: { quantity: existing.quantity + input.quantity },
          include: cartInclude,
        })
      : await this.prisma.storeCartItem.create({
          data: { userId, variantId: variant.id, studentId, quantity: input.quantity },
          include: cartInclude,
        });
    return this.cartLine(line);
  }

  /**
   * Changes a line's quantity, or moves it to another child (or "Para mí"). Moving onto a line of the same size
   * and child merges them; stock is checked against everything the user has of that size.
   */
  async updateCartItem(input: UpdateCartItemInput) {
    assertCanBuy(this.ctx);
    const userId = this.ctx.userId;
    const row = await this.prisma.storeCartItem.findFirst({
      where: { id: input.cartItemId, userId },
      include: { variant: { include: { product: true } } },
    });
    if (!row) throw new NotFoundException(apiError('store.cartItemNotFound'));
    const product = await this.ensureProductInOrg(row.variant.productId);
    await this.assertAvailable(row.variant.product.schoolId, true);
    if (!isBuyable(product)) {
      throw new ConflictException(apiError('store.productUnavailable'));
    }
    const target = input.studentId === undefined ? row.studentId : input.studentId;
    if (input.studentId !== undefined) await assertBuyerFor(this.prisma, this.ctx, product.schoolId, target);
    const lines = await this.prisma.storeCartItem.findMany({
      where: { userId, variantId: row.variantId },
      select: { id: true, quantity: true, studentId: true },
    });
    const merge = lines.find((l) => l.id !== row.id && l.studentId === target);
    const quantity = (input.quantity ?? row.quantity) + (merge?.quantity ?? 0);
    const others = lines.filter((l) => l.id !== row.id && l.id !== merge?.id).reduce((sum, l) => sum + l.quantity, 0);
    if (others + quantity > row.variant.stock) {
      throw new ConflictException(apiError('store.stockShort', { item: `${product.name} (${row.variant.label})` }));
    }
    const line = await this.prisma.$transaction(async (tx) => {
      if (merge) await tx.storeCartItem.delete({ where: { id: merge.id } });
      return tx.storeCartItem.update({
        where: { id: row.id },
        data: { quantity, studentId: target },
        include: cartInclude,
      });
    });
    return this.cartLine(line);
  }

  async removeFromCart(cartItemId: string) {
    const userId = this.ctx.userId;
    const row = await this.prisma.storeCartItem.findFirst({
      where: { id: cartItemId, userId },
      include: { variant: { select: { product: { select: { schoolId: true } } } } },
    });
    if (!row) throw new NotFoundException(apiError('store.cartItemNotFound'));
    await this.assertAvailable(row.variant.product.schoolId);
    await this.prisma.storeCartItem.delete({ where: { id: cartItemId } });
    return true;
  }

  async clearCart(schoolId: string) {
    requireText(schoolId, 'schoolId');
    await this.assertAvailable(schoolId);
    const userId = this.ctx.userId;
    await this.prisma.storeCartItem.deleteMany({
      where: { userId, variant: { product: { schoolId } } },
    });
    return true;
  }

  // --- Avisarme cuando abra (STO-001-S07 BR .6) ---
  /** A school of the caller's organization (404 otherwise), with a store they may see (OFF/DRAFT: 404). */
  private async reopenSchool(schoolId: string) {
    assertCanBuy(this.ctx);
    const inOrg = await this.prisma.school.count({ where: { id: schoolId, organizationId: this.orgId } });
    if (!inOrg) throw new NotFoundException(apiError('store.schoolDenied'));
    return assertStoreAvailable(this.prisma, this.ctx, schoolId);
  }

  /** Asks to be told when the paused store opens. Twice keeps one subscription; only while paused (409). */
  async subscribeReopen(schoolId: string) {
    const status = await this.reopenSchool(schoolId);
    if (status !== 'PAUSED') throw new ConflictException(apiError('store.notPaused'));
    const userId = this.ctx.userId;
    await this.prisma.storeReopenSubscription.upsert({
      where: { schoolId_userId: { schoolId, userId } },
      create: { schoolId, userId },
      update: {},
    });
    return { subscribed: true };
  }

  async unsubscribeReopen(schoolId: string) {
    await this.reopenSchool(schoolId);
    await this.prisma.storeReopenSubscription.deleteMany({ where: { schoolId, userId: this.ctx.userId } });
    return { subscribed: false };
  }

  // --- Orders ---
  /** What the store offers at checkout: payment (BR .14) and delivery (BR .13) switches and the pickup place. */
  private async checkoutSettings(schoolId: string) {
    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organizationId: this.orgId },
      select: {
        storeSettings: {
          select: {
            cardEnabled: true,
            chargeToAccountEnabled: true,
            pickupEnabled: true,
            classroomDeliveryEnabled: true,
            pickupLocation: true,
            pickupHours: true,
          },
        },
      },
    });
    const settings = school?.storeSettings;
    return {
      cardEnabled: settings?.cardEnabled ?? true,
      chargeToAccountEnabled: settings?.chargeToAccountEnabled ?? false,
      pickupEnabled: settings?.pickupEnabled ?? true,
      classroomDeliveryEnabled: settings?.classroomDeliveryEnabled ?? false,
      pickupLocation: settings?.pickupLocation ?? null,
      pickupHours: settings?.pickupHours ?? null,
    };
  }

  /**
   * BR .14 (S09): the payment methods this caller is offered, and why the family account isn't when the store has it
   * on. The family account needs a guardian and an account in this school for every child in the cart (mixed
   * children: one method covers the whole checkout), so the cart decides. Syncs the school's accounts first.
   */
  private async offeredMethods(schoolId: string, settings: Awaited<ReturnType<StoreService['checkoutSettings']>>) {
    let family = false;
    let familyUnavailable: Reason | null = null;
    let accounts = new Map<string, string>();
    // STO-001-S10: a cart with any digital line can't be paid at pickup.
    const hasDigital = (
      await this.prisma.storeCartItem.findMany({
        where: { userId: this.ctx.userId, variant: { product: { schoolId } } },
        select: { variant: { select: { product: { select: { fulfillment: true } } } } },
      })
    ).some((line) => line.variant?.product?.fulfillment === 'DIGITAL');
    if (settings.chargeToAccountEnabled && isGuardianCaller(this.ctx)) {
      const cart = await this.prisma.storeCartItem.findMany({
        where: { userId: this.ctx.userId, studentId: { not: null }, variant: { product: { schoolId } } },
        select: { studentId: true },
      });
      const ids = [...new Set(cart.map((line) => line.studentId as string))];
      accounts = (await this.finance?.accountsOf(schoolId, ids)) ?? new Map();
      const missing = ids.filter((id) => !accounts.has(id));
      if (missing.length) {
        const children = await buyableChildren(this.prisma, this.ctx.userId, schoolId);
        const child = children.find((c) => c.id === missing[0]);
        familyUnavailable = child
          ? { key: 'store.noFamilyAccountFor', params: { name: `${child.firstName} ${child.fatherName}`.trim() } }
          : { key: 'store.noFamilyAccountStudent' };
      } else {
        family = true;
      }
    }
    return {
      methods: paymentMethodsFor(this.ctx, settings.cardEnabled, family, hasDigital),
      familyUnavailable,
      accounts,
      hasDigital,
    };
  }

  /**
   * BR .14 / BR .12 / BR .13: the payment methods, the children the caller can buy for (the chips) and the delivery
   * each one is offered.
   */
  async checkoutOptions(schoolId: string, acceptLanguage?: string) {
    assertCanBuy(this.ctx);
    await this.assertAvailable(schoolId);
    const settings = await this.checkoutSettings(schoolId);
    const children = await buyableChildren(this.prisma, this.ctx.userId, schoolId);
    const offered = await this.offeredMethods(schoolId, settings);
    return {
      methods: offered.methods,
      hasDigital: offered.hasDigital,
      familyAccountUnavailable: await this.reasonText(offered.familyUnavailable, acceptLanguage),
      children: children.map((c) => ({
        id: c.id,
        firstName: c.firstName,
        classGroupName: c.classGroup?.name ?? null,
        deliveryMethods: childDeliveryMethods(settings, c),
      })),
      canBuyForMe: canBuyForSelf(this.ctx),
      selfDeliveryMethods: canBuyForSelf(this.ctx) ? selfDeliveryMethods(settings) : [],
      pickupLocation: settings.pickupEnabled ? settings.pickupLocation : null,
      pickupHours: settings.pickupEnabled ? settings.pickupHours : null,
    };
  }

  /** BR-LOC-001.11: a reason sent as data, in the request's language. */
  private async reasonText(reason: Reason | null, acceptLanguage: string | undefined): Promise<string | null> {
    if (!reason) return null;
    const user = this.request.user as LanguageRequest['user'];
    const language = await requestLanguage({ headers: { 'accept-language': acceptLanguage }, user }, () => this.prisma);
    return errorText(reason.key, reason.params, language);
  }

  /**
   * BR .16: one order per child in the cart, plus one for "Para mí", in one transaction: each with its own number and
   * pickup code, its child, its delivery and (classroom) the class group's name at that moment. One payment method
   * and one note for all of them. Answers `{ orders }`, ordered by child name with "Para mí" last.
   */
  async checkout(input: CheckoutStoreInput) {
    assertCanBuy(this.ctx);
    await this.assertAvailable(input.schoolId, true);
    const settings = await this.checkoutSettings(input.schoolId);
    const paymentMethod = input.paymentMethod;
    const offered = await this.offeredMethods(input.schoolId, settings);
    if (!paymentMethod || !offered.methods.includes(paymentMethod)) {
      throw new ConflictException(
        paymentMethod === 'FAMILY_ACCOUNT' && offered.familyUnavailable
          ? apiError(offered.familyUnavailable.key, offered.familyUnavailable.params)
          : apiError(offered.hasDigital ? 'store.digitalPayment' : 'store.noPaymentMethod'),
      );
    }
    const notes = (input.notes ?? '').trim();
    if (notes.length > NOTE_MAX) throw new BadRequestException(apiError('store.noteTooLong', { max: NOTE_MAX }));
    const userId = this.ctx.userId;
    const items = await this.prisma.storeCartItem.findMany({
      where: { userId, variant: { product: { schoolId: input.schoolId } } },
      include: { variant: { include: { product: { include: { category: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    if (!items.length) {
      throw new ForbiddenException(apiError('store.cartEmpty'));
    }
    // BR .12 again: a child can change between adding to the cart and paying.
    const children = new Map((await buyableChildren(this.prisma, userId, input.schoolId)).map((c) => [c.id, c]));
    for (const line of items) {
      if (line.studentId ? !children.has(line.studentId) : !canBuyForSelf(this.ctx)) {
        throw new BadRequestException(apiError('store.notYourChild'));
      }
    }
    // STO-001-S10 BR .17: a line for an event that has passed (added earlier) blocks the checkout.
    for (const line of items) assertEventOpen(line.variant.product);
    // Stock across all the lines of a size.
    const wanted = new Map<string, number>();
    for (const line of items) wanted.set(line.variantId, (wanted.get(line.variantId) ?? 0) + line.quantity);
    for (const line of items) {
      if (!isBuyable(line.variant.product) || (wanted.get(line.variantId) ?? 0) > line.variant.stock) {
        throw new ConflictException(apiError('store.stockShort', { item: `${line.variant.product.name} (${line.variant.label})` }));
      }
    }
    // BR .16 / S10 BR .16: one physical and one digital order per child (and "Para mí"): children by first name,
    // "Para mí" last, the physical order before the digital one.
    const groups = new Map<string, { studentId: string | null; digital: boolean; lines: typeof items }>();
    for (const line of items) {
      const digital = isDigital(line.variant.product);
      const id = `${line.studentId ?? ''}|${digital ? 'D' : 'P'}`;
      const group = groups.get(id) ?? { studentId: line.studentId, digital, lines: [] };
      group.lines.push(line);
      groups.set(id, group);
    }
    const ordered = [...groups.values()].sort((a, b) => {
      if (a.studentId !== b.studentId) {
        if (a.studentId === null || b.studentId === null) return a.studentId === null ? 1 : -1;
        return (children.get(a.studentId)?.firstName ?? '').localeCompare(children.get(b.studentId)?.firstName ?? '');
      }
      return Number(a.digital) - Number(b.digital);
    });
    // The delivery choice belongs to the physical order; a digital order has none.
    const physical = new Set(ordered.filter((g) => !g.digital).map((g) => g.studentId));
    const chosen = new Map<string | null, string>();
    for (const d of input.deliveries ?? []) {
      const key = d.studentId ?? null;
      if (chosen.has(key) || !physical.has(key)) {
        throw new BadRequestException(apiError('store.deliveryMismatch'));
      }
      chosen.set(key, d.method);
    }
    const plans = ordered.map((group) => {
      const key = group.studentId;
      const child = key ? children.get(key) : null;
      // BR .13: every child order keeps the group the child had, pickup (and digital) included.
      const classGroupName = child?.classGroup?.name ?? null;
      if (group.digital) {
        return { studentId: key, lines: group.lines, deliveryMethod: 'DIGITAL' as $Enums.StoreDeliveryMethod, classGroupName };
      }
      const offered = child ? childDeliveryMethods(settings, child) : selfDeliveryMethods(settings);
      const method = chosen.get(key);
      if (!offered.length) throw new ConflictException(noDelivery(child));
      if (!method) throw new BadRequestException(apiError('store.deliveryRequired'));
      if (!offered.includes(method as $Enums.StoreDeliveryMethod)) {
        throw new ConflictException(noDelivery(child));
      }
      return { studentId: key, lines: group.lines, deliveryMethod: method as $Enums.StoreDeliveryMethod, classGroupName };
    });
    // BR .15: each child's order is charged to that child's account; both are read before the transaction.
    const family =
      paymentMethod === 'FAMILY_ACCOUNT'
        ? await this.prisma.school.findFirstOrThrow({
            where: { id: input.schoolId, organizationId: this.orgId },
            select: { id: true, organizationId: true, currentYear: true, timezone: true },
          })
        : null;
    const orders = await this.prisma.$transaction(async (tx) => {
      // BR .11: the guarded decrement is the real check; the pre-check above only fails early.
      await moveStock(
        tx,
        'take',
        items.map((line) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          label: `${line.variant.product.name} (${line.variant.label})`,
        })),
      );
      const created = [];
      for (const plan of plans) {
        const total = plan.lines.reduce(
          (sum, line) => sum.add(new Prisma.Decimal(line.variant.product.price).mul(line.quantity)),
          new Prisma.Decimal(0),
        );
        const number = await this.nextOrderNumber(tx, input.schoolId);
        // STO-001-S10: a digital order paid on the family account is delivered at once, with its codes.
        const delivered = plan.deliveryMethod === 'DIGITAL' && !!family;
        created.push(
          await tx.storeOrder.create({
            data: {
              schoolId: input.schoolId,
              number,
              pickupCode: newPickupCode(),
              userId,
              studentId: plan.studentId,
              deliveryMethod: plan.deliveryMethod,
              classGroupName: plan.classGroupName,
              total,
              status: delivered ? $Enums.StoreOrderStatus.DELIVERED : $Enums.StoreOrderStatus.PENDING,
              deliveredAt: delivered ? new Date() : null,
              paymentStatus: $Enums.StorePaymentStatus.PENDING,
              paymentMethod,
              notes: notes || null,
              items: {
                create: plan.lines.map((line) => ({
                  productId: line.variant.productId,
                  variantId: line.variantId,
                  variantLabel: line.variant.label,
                  quantity: line.quantity,
                  unitPrice: line.variant.product.price,
                })),
              },
            },
            include: orderInclude,
          }),
        );
        if (family) {
          const order = created[created.length - 1];
          const child = plan.studentId ? children.get(plan.studentId) : null;
          const accountId = plan.studentId ? offered.accounts.get(plan.studentId) : null;
          if (!child || !accountId) throw new ConflictException(apiError('store.noPaymentMethod'));
          await createStoreCharge(tx, {
            organizationId: family.organizationId,
            schoolId: family.id,
            accountId,
            orderId: order.id,
            orderLabel: formatOrderNumber(order.number),
            childName: `${child.firstName} ${child.fatherName}`.trim(),
            total: order.total,
            year: family.currentYear,
            dueDate: new Date(`${schoolLocalTime(order.createdAt, family.timezone).date}T00:00:00.000Z`),
            createdById: userId,
          });
          if (delivered) {
            await issueTickets(tx, input.schoolId, order.items);
            created[created.length - 1] = await tx.storeOrder.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
          }
        }
      }
      await tx.storeCartItem.deleteMany({
        where: { userId, variant: { product: { schoolId: input.schoolId } } },
      });
      return created;
    });
    for (const order of orders) {
      await this.notifyNewOrder(order.id);
      if (order.deliveryMethod === 'DIGITAL' && order.status === 'DELIVERED') await this.notifyTickets(order.id);
    }
    return { orders: await Promise.all(orders.map((order) => this.present(order, { operator: false }))) };
  }

  /**
   * BR .16: the next number of the school, taken inside the checkout's transaction the way finance receipts are.
   * The sequence row is the school's lock; a school with no settings row gets an OFF one to hold it.
   */
  private async nextOrderNumber(tx: Prisma.TransactionClient, schoolId: string): Promise<number> {
    await tx.$executeRaw`INSERT INTO "store_settings" ("id", "schoolId", "status", "updatedAt")
      VALUES (${`sto_${schoolId}`}, ${schoolId}, 'OFF', now()) ON CONFLICT ("schoolId") DO NOTHING`;
    const [{ orderSequence }] = await tx.$queryRaw<{ orderSequence: number }[]>`UPDATE "store_settings"
      SET "orderSequence" = "orderSequence" + 1, "updatedAt" = now() WHERE "schoolId" = ${schoolId} RETURNING "orderSequence"`;
    return orderSequence;
  }

  /**
   * What the API shows of an order: its number, the buyer, and the pickup code (BR .16): the buyer gets it only
   * while the order is READY; managers and admins always (`operator`). Operators also get the allowed actions.
   */
  private async present<T extends OrderRow>(order: T, view: { operator: boolean; ownPurchase?: boolean }) {
    const { school, user, student, deliveredBy, cancelledBy, charge, ...rest } = order;
    // BR .16: the buyer sees the code only on a READY pickup order; a classroom order has none for them.
    // STO-001-S10: a digital order has no pickup code, for anyone.
    const code =
      order.deliveryMethod === 'DIGITAL'
        ? null
        : view.operator || (order.status === 'READY' && order.deliveryMethod !== 'CLASSROOM')
          ? order.pickupCode
          : null;
    const items = await Promise.all(
      (rest.items ?? []).map(async (item) => (item.product ? { ...item, product: await this.withPhoto(item.product) } : item)),
    );
    return {
      ...rest,
      items,
      numberLabel: order.number == null ? null : formatOrderNumber(order.number),
      pickupCode: code ?? null,
      studentName: student?.firstName ?? null,
      studentLastName: student?.fatherName ?? null,
      // The buyer's own purchase as a non-guardian (teacher, staff): "Mí". A guardian's order without a child has none.
      // The back office reads it as the S17 rule (`ownPurchase`): no child and the buyer isn't a guardian.
      forSelf: view.operator ? !!view.ownPurchase : !student && canBuyForSelf(this.ctx),
      buyer: user ? { id: user.id, name: personName(user) } : null,
      deliveredByName: deliveredBy ? personName(deliveredBy) : null,
      cancelledByName: cancelledBy ? personName(cancelledBy) : null,
      currencyCode: school?.currencyCode ?? null,
      pickup: school?.storeSettings
        ? {
            enabled: school.storeSettings.pickupEnabled,
            location: school.storeSettings.pickupLocation,
            hours: school.storeSettings.pickupHours,
          }
        : null,
      chargePaidAmount: view.operator && charge ? Number(charge.paidAmount) : null,
      actions: view.operator
        ? orderActions({ ...order, eventAt: ticketEventAt(order.items) }, new Date(), school?.timezone)
        : null,
    };
  }

  /** STO-001-S03 FR .11: tell the store's managers. A failure is logged and never fails the checkout. */
  private async notifyNewOrder(orderId: string): Promise<void> {
    try {
      await notifyStoreOrderNew(this.prisma as never, orderId, this.push);
    } catch (error) {
      this.logger.error(`Order ${orderId}: manager notification failed: ${errorSummary(error)}`);
    }
  }

  /** STO-001-S10: tell the buyer their codes are ready (in-app and push). A failure is logged, never raised. */
  private async notifyTickets(orderId: string): Promise<void> {
    try {
      await notifyStoreTicketsReady(this.prisma as never, orderId, this.push);
    } catch (error) {
      this.logger.error(`Order ${orderId}: tickets notification failed: ${errorSummary(error)}`);
    }
  }

  /** STO-001-S20: tell the buyer their codes were voided and how the money comes back (in-app, push, email). */
  private async notifyTicketsVoided(orderId: string, credited: number): Promise<void> {
    try {
      await notifyStoreTicketsVoided(this.prisma as never, orderId, { push: this.push, credited });
    } catch (error) {
      this.logger.error(`Order ${orderId}: voided tickets notification failed: ${errorSummary(error)}`);
    }
  }

  /**
   * One mock payment for the orders of one checkout (STO-001-S08): BR .19 is checked on each, and the payment applies
   * to all of them or to none. Answers `{ orders }`.
   */
  async processPayment(input: ProcessStorePaymentInput) {
    assertCanBuy(this.ctx);
    const ids = [...new Set(input.orderIds ?? [])];
    if (!ids.length) throw new BadRequestException(apiError('store.ordersRequired'));
    const found = await this.prisma.storeOrder.findMany({
      where: {
        id: { in: ids },
        school: { organizationId: this.orgId },
      },
      include: { items: true },
    });
    if (found.length !== ids.length) throw new NotFoundException(apiError('store.orderNotFound'));
    for (const order of found) {
      if (order.userId !== this.ctx.userId) {
        throw new ForbiddenException(apiError('store.notAllowed'));
      }
    }
    for (const schoolId of new Set(found.map((o) => o.schoolId))) await this.assertAvailable(schoolId);
    // BR .19: only the caller's own card orders that are still unpaid and neither cancelled nor delivered.
    for (const order of found) {
      if (
        order.paymentMethod !== 'CARD' ||
        (order.paymentStatus !== 'PENDING' && order.paymentStatus !== 'FAILED') ||
        order.status === 'CANCELLED' ||
        order.status === 'DELIVERED'
      ) {
        throw new ConflictException(apiError('store.orderNotPayable'));
      }
    }
    const success = input.simulateSuccess !== false;
    const updated = await this.prisma.$transaction(async (tx) => {
      const rows = [];
      for (const order of found) {
        const digital = success && order.deliveryMethod === 'DIGITAL';
        // STO-001-S10 BR .17: a paid digital order gets its codes and is delivered on the spot.
        if (digital) await issueTickets(tx, order.schoolId, order.items);
        rows.push(
          await tx.storeOrder.update({
            where: { id: order.id },
            data: success
              ? {
                  paymentStatus: $Enums.StorePaymentStatus.PAID,
                  ...(digital
                    ? { status: $Enums.StoreOrderStatus.DELIVERED, deliveredAt: new Date() }
                    : // Only a new order becomes CONFIRMED; paying never moves one the school has already worked on.
                      order.status === 'PENDING'
                      ? { status: $Enums.StoreOrderStatus.CONFIRMED }
                      : {}),
                }
              : { paymentStatus: $Enums.StorePaymentStatus.FAILED },
            include: orderInclude,
          }),
        );
      }
      return rows;
    });
    updated.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    if (success) for (const order of updated) if (order.deliveryMethod === 'DIGITAL') await this.notifyTickets(order.id);
    return { orders: await Promise.all(updated.map((order) => this.present(order, { operator: false }))) };
  }

  async myOrders(schoolId: string) {
    const orders = await this.prisma.storeOrder.findMany({
      where: {
        schoolId,
        userId: this.ctx.userId,
        school: { organizationId: this.orgId },
      },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(orders.map((o) => this.present(o, { operator: false })));
  }

  /** The buyer reads their own order; anyone else needs back-office access to its school (BR .8, S04). */
  async storeOrder(id: string) {
    const order = await this.prisma.storeOrder.findFirst({
      where: {
        id,
        school: { organizationId: this.orgId },
      },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException(apiError('store.orderNotFound'));
    const own = order.userId === this.ctx.userId;
    if (!own) await this.operate(order.schoolId);
    const ownPurchase = !own && !order.studentId && !(await this.isGuardian(order.userId));
    return this.present(order, { operator: !own, ownPurchase });
  }

  /**
   * FR .10: one column of the orders board, newest first, 50 at a time. `q` matches the number (`T-0007`,
   * `0007`, `7`) or the buyer's name, case- and accent-insensitive. Cancelled orders aren't on the board.
   */
  async storeOrdersAdmin(
    schoolId: string,
    stage: BoardStage = 'NEW',
    q?: string,
    skip = 0,
    take = BOARD_PAGE_SIZE,
    filters: { delivery?: string; group?: string } = {},
  ) {
    await this.operate(schoolId);
    if (!BOARD_STAGES.includes(stage)) throw new BadRequestException('Etapa no válida.');
    const delivery = (filters.delivery ?? '').trim();
    if (delivery && delivery !== 'CLASSROOM' && delivery !== 'PICKUP' && delivery !== 'DIGITAL') {
      throw new BadRequestException('Entrega no válida.');
    }
    const group = (filters.group ?? '').trim();
    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organizationId: this.orgId },
      select: { timezone: true, currencyCode: true },
    });
    const where: Prisma.StoreOrderWhereInput = {
      schoolId,
      ...stageWhere(stage, new Date(), school?.timezone, delivery === 'DIGITAL'),
      ...(delivery ? { deliveryMethod: delivery as $Enums.StoreDeliveryMethod } : {}),
      ...(group ? { classGroupName: group } : {}),
    };
    const pageSize = Math.min(Math.max(Math.trunc(take) || BOARD_PAGE_SIZE, 1), BOARD_PAGE_SIZE);
    const offset = Math.max(Math.trunc(skip) || 0, 0);
    const orderBy = [{ createdAt: 'desc' as const }, { number: 'desc' as const }];
    const select = {
      id: true,
      number: true,
      total: true,
      status: true,
      paymentStatus: true,
      createdAt: true,
      readyAt: true,
      deliveredAt: true,
      deliveryMethod: true,
      classGroupName: true,
      userId: true,
      studentId: true,
      student: { select: { id: true, firstName: true, fatherName: true } },
      user: PERSON,
      items: { select: { quantity: true } },
    } satisfies Prisma.StoreOrderSelect;

    const term = (q ?? '').trim();
    let rows: Prisma.StoreOrderGetPayload<{ select: typeof select }>[];
    let total: number;
    if (term) {
      const wanted = parseOrderNumberQuery(term);
      const needle = fold(term);
      const candidates = await this.prisma.storeOrder.findMany({
        where,
        select,
        orderBy,
        take: SEARCH_CANDIDATES,
      });
      const matches = candidates.filter((o) => matchesBoardQuery(o, wanted, needle));
      total = matches.length;
      rows = matches.slice(offset, offset + pageSize);
    } else {
      [rows, total] = await Promise.all([
        this.prisma.storeOrder.findMany({ where, select, orderBy, skip: offset, take: pageSize }),
        this.prisma.storeOrder.count({ where }),
      ]);
    }
    // Own purchase: no child, and the buyer has no guardian profile in the organization (the rule S08 used for "Mí").
    const buyerIds = [...new Set(rows.filter((o) => !o.studentId).map((o) => o.userId))];
    const guardians = buyerIds.length
      ? await this.prisma.parent.findMany({
          where: { organizationId: this.orgId, userId: { in: buyerIds } },
          select: { userId: true },
        })
      : [];
    const guardianIds = new Set(guardians.map((g) => g.userId));
    const items: BoardOrder[] = rows.map((o) => ({
      id: o.id,
      number: o.number,
      numberLabel: formatOrderNumber(o.number),
      buyer: { id: o.user.id, name: personName(o.user) },
      child: o.student
        ? { id: o.student.id, firstName: o.student.firstName, lastName: o.student.fatherName }
        : null,
      classGroupName: o.classGroupName,
      deliveryMethod: o.deliveryMethod,
      forSelf: !o.studentId && !guardianIds.has(o.userId),
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      total: o.total,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
      readyAt: o.readyAt,
      deliveredAt: o.deliveredAt,
    }));
    return { items, total, currencyCode: school?.currencyCode ?? null };
  }

  /**
   * FR .10 (STO-001-S18): the classroom delivery list. `READY` + `CLASSROOM` orders of the school, narrowed by the
   * board's group and search, grouped by group name and sorted by the child's surname then first name. No row cap.
   */
  async classroomList(schoolId: string, group?: string, q?: string) {
    await this.operate(schoolId);
    const groupName = (group ?? '').trim();
    const rows = await this.prisma.storeOrder.findMany({
      where: {
        schoolId,
        status: 'READY',
        deliveryMethod: 'CLASSROOM',
        classGroupName: groupName ? groupName : { not: null },
      },
      select: {
        id: true,
        number: true,
        notes: true,
        classGroupName: true,
        student: { select: { id: true, firstName: true, fatherName: true } },
        user: PERSON,
        items: { select: { quantity: true, variantLabel: true, product: { select: { name: true } } } },
      },
    });
    const term = (q ?? '').trim();
    const wanted = term ? parseOrderNumberQuery(term) : null;
    const needle = fold(term);
    const kept = term ? rows.filter((o) => matchesBoardQuery(o, wanted, needle)) : rows;
    const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
    const byGroup = new Map<string, typeof kept>();
    for (const o of kept) {
      if (!o.classGroupName) continue;
      byGroup.set(o.classGroupName, [...(byGroup.get(o.classGroupName) ?? []), o]);
    }
    const groups = [...byGroup.keys()]
      .sort(collator.compare)
      .map((name) => ({
        name,
        orders: byGroup
          .get(name)!
          .sort(
            (a, b) =>
              collator.compare(a.student?.fatherName ?? '', b.student?.fatherName ?? '') ||
              collator.compare(a.student?.firstName ?? '', b.student?.firstName ?? '') ||
              a.number - b.number,
          )
          .map((o) => ({
            id: o.id,
            number: o.number,
            numberLabel: formatOrderNumber(o.number),
            childFirstName: o.student?.firstName ?? '',
            childLastName: o.student?.fatherName ?? '',
            items: o.items.map((i) => ({
              quantity: i.quantity,
              productName: i.product?.name ?? '',
              variantLabel: i.variantLabel,
            })),
            notes: o.notes,
          })),
      }));
    return { groups, total: kept.length };
  }

  /** Whether the user has a guardian profile in the organization (what separates "Para sí" from a pre-S08 parent order). */
  private async isGuardian(userId: string): Promise<boolean> {
    return (await this.prisma.parent.count({ where: { organizationId: this.orgId, userId } })) > 0;
  }

  /** FR .10: the group names the board can filter by, from the snapshots of this store's orders, in name order. */
  async storeOrderGroups(schoolId: string): Promise<string[]> {
    await this.operate(schoolId);
    const rows = await this.prisma.storeOrder.findMany({
      where: { schoolId, classGroupName: { not: null } },
      distinct: ['classGroupName'],
      select: { classGroupName: true },
    });
    return rows.map((r) => r.classGroupName as string).sort((a, b) => a.localeCompare(b));
  }

  /**
   * BR .9 / .10: moves an order one step along the transitions table, or cancels it with a reason (stock back,
   * paid card orders marked refunded). 403 outside the school's back office, 409 for a step the table refuses.
   */
  async updateOrderStatus(input: UpdateStoreOrderStatusInput) {
    const order = await this.prisma.storeOrder.findFirst({
      where: {
        id: input.orderId,
        school: { organizationId: this.orgId },
      },
      include: {
        items: { include: { product: { select: { fulfillment: true, eventAt: true } } } },
        school: { select: { timezone: true } },
      },
    });
    if (!order) throw new NotFoundException(apiError('store.orderNotFound'));
    await this.operate(order.schoolId);
    const transition = resolveTransition({ ...order, eventAt: ticketEventAt(order.items) }, input.status, {
      now: new Date(),
      timezone: order.school.timezone,
      userId: this.ctx.userId,
      reason: input.reason,
    });
    const digital = order.deliveryMethod === 'DIGITAL';
    const outcome = await this.prisma.$transaction(async (tx) => {
      // Two managers acting on the same order: the one that still finds the status it read wins.
      const { count } = await tx.storeOrder.updateMany({
        where: { id: order.id, status: order.status },
        data: transition.patch,
      });
      if (count === 0) throw new ConflictException(apiError('store.transitionDenied'));
      const result = { voided: 0, credited: 0 };
      if (transition.kind === 'cancel') {
        await moveStock(tx, 'give', order.items);
        // S09 BR .10 / .15: the unpaid charge goes with the order; a paid one blocks the cancel (409), except for
        // a ticket order (S20 BR .10), whose paid part becomes saldo a favor.
        if (order.paymentMethod === 'FAMILY_ACCOUNT') {
          const refund = await cancelChargeOfOrder(tx, order.id, transition.patch.cancelReason as string, this.ctx.userId, {
            refundPaid: digital,
          });
          result.credited = refund.credited;
          if (refund.credited > 0) await tx.storeOrder.update({ where: { id: order.id }, data: { paymentStatus: 'REFUNDED' } });
        }
        // S20 BR .17: every code of the order stops working; none is deleted.
        if (digital) {
          const { count: voided } = await tx.storeTicket.updateMany({
            where: { orderItem: { orderId: order.id }, voidedAt: null },
            data: { voidedAt: transition.patch.cancelledAt as Date },
          });
          result.voided = voided;
        }
      }
      return result;
    });
    if (transition.patch.status === 'READY') await this.notifyBuyer(order.id, 'ready');
    // S20: a cancelled ticket order with codes says the codes no longer work, not that stock went back to the store.
    if (transition.kind === 'cancel') {
      if (outcome.voided > 0) await this.notifyTicketsVoided(order.id, outcome.credited);
      else await this.notifyBuyer(order.id, 'cancelled');
    }
    return this.storeOrder(order.id);
  }

  /**
   * STO-001-S16 BR .10: the buyer cancels their own order while it is Nuevo: no reason, stock back, a paid card
   * order REFUNDED (mock). Works on a paused store (BR .2 blocks only the cart and checkout). Someone else's
   * order is a 404; managers are told in-app when their new-order notices are on.
   */
  async cancelMyOrder(id: string) {
    assertCanBuy(this.ctx);
    const order = await this.prisma.storeOrder.findFirst({
      where: { id, school: { organizationId: this.orgId } },
      include: { items: true },
    });
    if (!order || order.userId !== this.ctx.userId) throw new NotFoundException(apiError('store.orderNotFound'));
    const transition = resolveBuyerCancel(order, { now: new Date(), userId: this.ctx.userId });
    await this.prisma.$transaction(async (tx) => {
      // A manager moving the order at the same time wins: the guard still finds the status that was read.
      const { count } = await tx.storeOrder.updateMany({
        where: { id: order.id, status: order.status },
        data: transition.patch,
      });
      if (count === 0) throw new ConflictException(apiError('store.transitionDenied'));
      await moveStock(tx, 'give', order.items);
      if (order.paymentMethod === 'FAMILY_ACCOUNT') {
        await cancelChargeOfOrder(tx, order.id, CHARGE_CANCEL_REASON_BUYER, this.ctx.userId);
      }
    });
    try {
      await notifyStoreOrderCancelledByBuyer(this.prisma as never, order.id);
    } catch (error) {
      this.logger.error(`Order ${order.id}: manager cancel notice failed: ${errorSummary(error)}`);
    }
    return this.storeOrder(order.id);
  }

  /** FR .11: a failed notification, push or email is logged and never fails the status change. */
  private async notifyBuyer(orderId: string, kind: 'ready' | 'cancelled'): Promise<void> {
    try {
      const notify = kind === 'ready' ? notifyStoreOrderReady : notifyStoreOrderCancelled;
      await notify(this.prisma as never, orderId, { push: this.push });
    } catch (error) {
      this.logger.error(`Order ${orderId}: ${kind} notification failed: ${errorSummary(error)}`);
    }
  }
}

type OrderRow = {
  items: { product?: { imageUrl: string | null; imageKey?: string | null; fulfillment?: $Enums.StoreFulfillment | null; eventAt?: Date | null } | null }[];
  charge?: { paidAmount: Prisma.Decimal } | null;
  number: number;
  pickupCode: string;
  status: $Enums.StoreOrderStatus;
  paymentStatus: $Enums.StorePaymentStatus;
  deliveryMethod: $Enums.StoreDeliveryMethod;
  deliveredAt: Date | null;
  student?: { id: string; firstName: string; fatherName: string } | null;
  user?: { id: string; name: string | null; firstName: string; lastName: string } | null;
  deliveredBy?: { name: string | null; firstName: string; lastName: string } | null;
  cancelledBy?: { name: string | null; firstName: string; lastName: string } | null;
  school?: {
    timezone: string | null;
    currencyCode: string | null;
    storeSettings: { pickupEnabled: boolean; pickupLocation: string | null; pickupHours: string | null } | null;
  } | null;
};
