import { Prisma } from '@generated/prisma';
import { StoreProduct } from './store-product.entity';
import { StoreProductVariant } from './store-product-variant.entity';

/** STO-001-S10 BR .17: one code of a digital line. */
export class StoreTicket {
    id: string;

    code: string;
}

export class StoreOrderItem {
    id: string;

    orderId: string;

    productId: string;

    product: StoreProduct;

    variantId: string | null;

    variantLabel: string | null;

    variant: StoreProductVariant | null;

    quantity: number;

    unitPrice: Prisma.Decimal;

    /** STO-001-S10: the ticket codes of a digital line, one per unit (empty for the rest). */
    tickets: StoreTicket[];
}
