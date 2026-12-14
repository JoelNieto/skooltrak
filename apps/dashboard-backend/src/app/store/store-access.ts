import { $Enums } from '@generated/prisma';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma.service';

/** BR-STO-001.2 / .3: what a buyer gets for a store that isn't open to them. */
export const STORE_UNAVAILABLE = 'Tienda no disponible.';
export const STORE_PAUSED = 'La tienda está en pausa.';
export const STORE_TRANSITION_DENIED = 'Cambio de estado no permitido.';
export const STORE_SCHOOL_DENIED = 'Escuela no encontrada o sin acceso.';
/** STO-001-S03 BR .1 / .8. */
export const STORE_NOT_MANAGER = 'No eres encargado de esta tienda.';
export const STORE_ADMINS_ONLY_SWITCH = 'Solo la administración puede encender o apagar la tienda.';
export const STORE_ADMINS_ONLY_MANAGERS = 'Solo la administración puede cambiar los encargados.';
/** STO-001-S06 FR .14. */
export const STORE_ADMINS_ONLY_TEMPLATE = 'Solo la administración puede usar la plantilla.';
/** STO-001-S07 BR .12. */
export const STORE_STUDENTS_CANT_BUY = 'Los estudiantes no pueden comprar en la tienda.';
export const STORE_REOPEN_NOT_PAUSED = 'La tienda no está en pausa.';
export const STORE_ORDER_NOT_PAYABLE = 'Este pedido no se puede pagar.';
export const STORE_MANAGER_ROLES = ['STAFF', 'TEACHER'];
/** STO-001-S16 BR .14 / .10. */
export const STORE_NO_PAYMENT_METHOD = 'No hay un método de pago disponible para ti en esta tienda.';
export const STORE_ORDER_IN_PREPARATION = 'El pedido ya está en preparación.';

/** Orders that still need work from the school (BR-STO-001.2: they outlive a store that is switched off). */
export const OPEN_ORDER_STATUSES: $Enums.StoreOrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'READY'];

export type StoreCaller = {
  userId?: string;
  organizationId?: string | null;
  role?: string | null;
  permissions?: string[];
};

/**
 * BR-STO-001.6: a PAUSED store whose return date (`reopensAt`, local midnight of that day) has come counts as
 * OPEN. The row itself is rewritten on the store's next write (`StoreManageService`).
 */
export function effectiveStoreStatus(
  settings: { status: $Enums.StoreStatus; reopensAt?: Date | null } | null | undefined,
  now: Date = new Date(),
): $Enums.StoreStatus {
  if (!settings) return 'OFF';
  if (settings.status === 'PAUSED' && settings.reopensAt && settings.reopensAt.getTime() <= now.getTime()) {
    return 'OPEN';
  }
  return settings.status;
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/** STO-001-S07 BR .12: a user whose only role in the organization is student. */
export function isStudentCaller(user: StoreCaller | undefined): boolean {
  return (user?.role ?? '').toUpperCase() === 'STUDENT';
}

/** STO-001-S07 BR .12: students browse but never buy (403). */
export function assertCanBuy(user: StoreCaller | undefined): void {
  if (isStudentCaller(user)) throw new ForbiddenException(STORE_STUDENTS_CANT_BUY);
}

/** STO-001-S09 BR .14: guardians (and only they) can charge an order to a family account. */
export function isGuardianCaller(user: StoreCaller | undefined): boolean {
  return (user?.role ?? '').toUpperCase() === 'PARENT';
}

/**
 * STO-001-S16 / S09 BR .14: the payment methods offered to the caller, in order. The family account first, for a
 * guardian when `familyAccount` says the store has it on and every child in the cart has an account; then card when
 * the store has it on; pay at pickup always for teachers and staff, and for guardians only when neither card nor the
 * family account is available to them.
 */
export function paymentMethodsFor(
  user: StoreCaller | undefined,
  cardEnabled: boolean,
  familyAccount = false,
  hasDigital = false,
): $Enums.StorePaymentMethod[] {
  const methods: $Enums.StorePaymentMethod[] = [];
  const family = familyAccount && isGuardianCaller(user);
  if (family) methods.push('FAMILY_ACCOUNT');
  if (cardEnabled) methods.push('CARD');
  // STO-001-S10: tickets are never paid at pickup.
  if (!hasDigital && (!isGuardianCaller(user) || (!cardEnabled && !family))) methods.push('COUNTER');
  return methods;
}

/** Admins (and anyone holding MANAGE_STORE) preview a store that families can't see yet. */
export function canPreviewStore(user: StoreCaller | undefined): boolean {
  if (!user) return false;
  return ADMIN_ROLES.has((user.role ?? '').toUpperCase()) || !!user.permissions?.includes('MANAGE_STORE');
}

/** STO-001-S03: the store's administration (MANAGE_STORE): switches stores on and off, chooses the managers. */
export const isStoreAdmin = canPreviewStore;

/** STO-001-S03 BR .8: is the caller a manager of this school (a `StoreManager` row)? */
export async function isStoreManagerOf(
  prisma: PrismaService,
  user: StoreCaller | undefined,
  schoolId: string,
): Promise<boolean> {
  if (!user?.userId) return false;
  return (await prisma.storeManager.count({ where: { schoolId, userId: user.userId } })) > 0;
}

/**
 * STO-001-S03 BR .8: the one check behind every back-office endpoint. 403 for a school of another organization;
 * admins pass; a caller with OPERATE_STORE needs a `StoreManager` row for that school (403 otherwise).
 */
export async function assertCanOperate(
  prisma: PrismaService,
  user: StoreCaller | undefined,
  schoolId: string,
): Promise<void> {
  if (!user?.organizationId) throw new ForbiddenException('Organización requerida.');
  const school = await prisma.school.count({ where: { id: schoolId, organizationId: user.organizationId } });
  if (!school) throw new ForbiddenException(STORE_SCHOOL_DENIED);
  if (isStoreAdmin(user)) return;
  if (user.permissions?.includes('OPERATE_STORE') && (await isStoreManagerOf(prisma, user, schoolId))) return;
  throw new ForbiddenException(STORE_NOT_MANAGER);
}

/** Store statuses a caller may see: OPEN and PAUSED for everyone, plus DRAFT for admins (BR-STO-001.3). */
export function visibleStoreStatuses(user: StoreCaller | undefined): $Enums.StoreStatus[] {
  return canPreviewStore(user) ? ['DRAFT', 'OPEN', 'PAUSED'] : ['OPEN', 'PAUSED'];
}

/**
 * The store status of a school of the caller's organization (OFF when it has no settings row).
 * 403 when the school is another organization's, as `ensureSchoolInOrg` does.
 */
export async function storeStatusInOrg(
  prisma: PrismaService,
  user: StoreCaller | undefined,
  schoolId: string,
): Promise<$Enums.StoreStatus> {
  if (!user?.organizationId) throw new ForbiddenException('Organización requerida.');
  const school = await prisma.school.findFirst({
    where: { id: schoolId, organizationId: user.organizationId },
    select: { storeSettings: { select: { status: true, reopensAt: true } } },
  });
  if (!school) throw new ForbiddenException(STORE_SCHOOL_DENIED);
  return effectiveStoreStatus(school.storeSettings);
}

/**
 * Gate for the buyer endpoints (BR-STO-001.2). OFF and DRAFT answer 404 unless the caller may preview;
 * PAUSED answers 409 for writes (add to cart, update, checkout) and lets reads through.
 */
export async function assertStoreAvailable(
  prisma: PrismaService,
  user: StoreCaller | undefined,
  schoolId: string,
  options: { write?: boolean } = {},
): Promise<$Enums.StoreStatus> {
  const status = await storeStatusInOrg(prisma, user, schoolId);
  if (
    (status === 'OFF' || status === 'DRAFT') &&
    !canPreviewStore(user) &&
    !(await isStoreManagerOf(prisma, user, schoolId))
  ) {
    throw new NotFoundException(STORE_UNAVAILABLE);
  }
  if (options.write && status === 'PAUSED') {
    throw new ConflictException(STORE_PAUSED);
  }
  return status;
}
