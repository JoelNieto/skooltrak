import { Prisma } from '@generated/prisma';
import { $Enums } from '@generated/prisma';
import { StoreOrderItem } from './store-order-item.entity';

export class StoreOrder {
    id: string;

    schoolId: string;

    userId: string;

    total: Prisma.Decimal;

    status: $Enums.StoreOrderStatus;

    paymentStatus: $Enums.StorePaymentStatus;

    /** STO-001-S08 BR .16: the child the order is for; null is "Para mí". */
    studentId: string | null;

    deliveryMethod: $Enums.StoreDeliveryMethod;

    /** The child's class group when the order was placed (classroom delivery). */
    classGroupName: string | null;

    notes: string | null;

    createdAt: Date;

    updatedAt: Date;

    items: StoreOrderItem[];
}
