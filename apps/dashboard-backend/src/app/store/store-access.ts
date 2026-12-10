import { $Enums } from '@generated/prisma';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma.service';

/** BR-STO-001.2 / .3: what a buyer gets for a store that isn't open to them. */
export const STORE_UNAVAILABLE = 'Tienda no disponible.';
export const STORE_PAUSED = 'La tienda está en pausa.';
export const STORE_TRANSITION_DENIED = 'Cambio de estado no permitido.';
export const STORE_SCHOOL_DENIED = 'Escuela no encontrada o sin acceso.';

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

/** Admins (and anyone holding MANAGE_STORE) preview a store that families can't see yet. */
export function canPreviewStore(user: StoreCaller | undefined): boolean {
  if (!user) return false;
  return ADMIN_ROLES.has((user.role ?? '').toUpperCase()) || !!user.permissions?.includes('MANAGE_STORE');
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
  if ((status === 'OFF' || status === 'DRAFT') && !canPreviewStore(user)) {
    throw new NotFoundException(STORE_UNAVAILABLE);
  }
  if (options.write && status === 'PAUSED') {
    throw new ConflictException(STORE_PAUSED);
  }
  return status;
}
