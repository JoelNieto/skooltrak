import { $Enums } from '@generated/prisma';
import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma.service';
import type { StoreCaller } from './store-access';

/** STO-001-S08 BR .12: a child the guardian can't buy for in this store. */
export const STORE_NOT_YOUR_CHILD = 'Ese estudiante no está vinculado a tu cuenta en esta escuela.';
/** STO-001-S08 BR .13: teachers and staff buy "Para mí", always for pickup. */
export const STORE_NO_DELIVERY_FOR_ME = 'No hay una forma de entrega disponible para ti.';
export const noDeliveryFor = (name: string) => `No hay una forma de entrega disponible para ${name}.`;

export type BuyableChild = {
  id: string;
  firstName: string;
  fatherName: string;
  classGroupId: string | null;
  classGroup: { name: string } | null;
};

export type DeliverySettings = { pickupEnabled: boolean; classroomDeliveryEnabled: boolean };

/** Parents (guardians) never buy for themselves; every other role (teacher, staff, admin) does ("Para mí"). */
export function canBuyForSelf(user: StoreCaller | undefined): boolean {
  return (user?.role ?? '').toUpperCase() !== 'PARENT';
}

/**
 * BR .12: the children the caller can buy for in a school: linked to them, in that school, actively enrolled.
 * Sorted by first name, so the first one is the preselected chip.
 */
export async function buyableChildren(prisma: PrismaService, userId: string, schoolId: string): Promise<BuyableChild[]> {
  const rows = await prisma.student.findMany({
    where: { schoolId, enrollmentStatus: 'ACTIVE', parents: { some: { userId } } },
    select: {
      id: true,
      firstName: true,
      fatherName: true,
      classGroupId: true,
      classGroup: { select: { name: true } },
    },
  });
  return [...rows].sort((a, b) => a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id));
}

/**
 * BR .12: the line is for a buyable child, or (teachers and staff only) for the caller. 400 otherwise, so the cart
 * and checkout answer alike. Returns the child when there is one.
 */
export async function assertBuyerFor(
  prisma: PrismaService,
  user: StoreCaller & { userId: string },
  schoolId: string,
  studentId: string | null | undefined,
): Promise<BuyableChild | null> {
  if (!studentId) {
    if (!canBuyForSelf(user)) throw new BadRequestException(STORE_NOT_YOUR_CHILD);
    return null;
  }
  const child = (await buyableChildren(prisma, user.userId, schoolId)).find((c) => c.id === studentId);
  if (!child) throw new BadRequestException(STORE_NOT_YOUR_CHILD);
  return child;
}

/** BR .13: the ways to deliver one child's order, classroom first. Classroom needs the switch on and a class group. */
export function childDeliveryMethods(
  settings: DeliverySettings,
  child: Pick<BuyableChild, 'classGroupId'>,
): $Enums.StoreDeliveryMethod[] {
  const methods: $Enums.StoreDeliveryMethod[] = [];
  if (settings.classroomDeliveryEnabled && child.classGroupId) methods.push('CLASSROOM');
  if (settings.pickupEnabled) methods.push('PICKUP');
  return methods;
}

/** BR .13: "Para mí" is always pickup. */
export function selfDeliveryMethods(settings: DeliverySettings): $Enums.StoreDeliveryMethod[] {
  return settings.pickupEnabled ? ['PICKUP'] : [];
}

/** STO-001-S09 BR .14: why the family account isn't offered: the first child of the cart with no account in this school. */
export const noFamilyAccountFor = (name: string) =>
  `Cuenta familiar no está disponible: ${name} no tiene cuenta en este colegio.`;
