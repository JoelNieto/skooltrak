import { StoreProduct } from './store-product.entity';
import { StoreProductVariant } from './store-product-variant.entity';

export class StoreCartItem {
    id: string;

    userId: string;

    variantId: string;

  /** STO-001-S08: the child the line is for; null is "Para mí". */
    studentId: string | null;

  student: { id: string; firstName: string } | null;

    variant: StoreProductVariant;

  /** Resolved from variant.product */
    product: StoreProduct;

    quantity: number;

    createdAt: Date;

    updatedAt: Date;
}
