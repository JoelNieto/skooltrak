import { APIRequestContext, expect } from '@playwright/test';

type Headers = Record<string, string>;
export type StoreChild = { id: string; firstName: string; classGroupName: string | null; deliveryMethods: string[] };

/** STO-001-S08: the children a guardian can buy for in a school, as the checkout options list them. */
export async function childrenOf(request: APIRequestContext, headers: Headers, schoolId: string): Promise<StoreChild[]> {
  const res = await request.get(`/api/v1/store/checkout/options?schoolId=${schoolId}`, { headers });
  expect(res.status()).toBe(200);
  return ((await res.json()) as { children: StoreChild[] }).children;
}

/** The id of one of the guardian's children, by first name. */
export async function childId(request: APIRequestContext, headers: Headers, schoolId: string, firstName = 'Ana'): Promise<string> {
  const child = (await childrenOf(request, headers, schoolId)).find((c) => c.firstName === firstName);
  expect(child, `${firstName} in the checkout options`).toBeTruthy();
  return child!.id;
}

/**
 * Puts `quantity` of a size in the cart for a child (the guardian's own) and checks out with pickup (or classroom
 * delivery, when `delivery` says so and the store has it on). Returns the
 * orders of the checkout, as the API answers them.
 */
export async function placeOrderFor(
  request: APIRequestContext,
  headers: Headers,
  input: { schoolId: string; variantId: string; quantity?: number; paymentMethod?: 'CARD' | 'COUNTER'; child?: string; delivery?: 'PICKUP' | 'CLASSROOM' },
): Promise<{ id: string; numberLabel: string }[]> {
  const studentId = await childId(request, headers, input.schoolId, input.child);
  const add = await request.post('/api/v1/store/cart/items', {
    headers,
    data: { variantId: input.variantId, quantity: input.quantity ?? 1, studentId },
  });
  expect(add.ok(), await add.text()).toBeTruthy();
  const placed = await request.post('/api/v1/store/checkout', {
    headers,
    data: {
      schoolId: input.schoolId,
      paymentMethod: input.paymentMethod ?? 'CARD',
      deliveries: [{ studentId, method: input.delivery ?? 'PICKUP' }],
    },
  });
  expect(placed.ok(), await placed.text()).toBeTruthy();
  return ((await placed.json()) as { orders: { id: string; numberLabel: string }[] }).orders;
}
