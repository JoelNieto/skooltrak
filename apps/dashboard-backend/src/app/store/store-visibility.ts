import { Prisma } from '@generated/prisma';

/** BR-STO-001.11: a buyer sees a product that is active and whose category is none or active (the rule `missingToOpen` uses). */
export const visibleProductWhere = {
  active: true,
  OR: [{ categoryId: null }, { category: { is: { active: true } } }],
} satisfies Prisma.StoreProductWhereInput;

/** The same rule for a product row already loaded with its category. */
export const isBuyable = (product: { active: boolean; category?: { active: boolean } | null }) =>
  product.active && (product.category?.active ?? true);
