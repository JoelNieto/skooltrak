import type { StoreCheckoutOptionsData } from './store';
import {
  isDigitalProduct,
  type BuyerOrderPayment,
  type StoreDeliveryMethodValue,
  type StorePaymentMethodValue,
} from './store-format';

/**
 * Buying in the store (cart, checkout, confirmation): the wording and the grouping the web storefront and the
 * family app share (moved from the web in STO-001-S12).
 */

/** The family's note for the store (STO-001-S16): at most this many characters. */
export const STORE_NOTE_MAX = 300;

/** The key of "Para mí" where a child's id would go (teachers and staff, on the web only). */
export const FOR_ME = 'me';

/** Where the family pays what the store charged to its account (STO-001-S09), in the web app. */
export const FAMILY_ACCOUNT_STATEMENT_LINK = '/parent/finances';

export const PAYMENT_FAILED_TEXT = 'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.';

/** What the buyer is told about each method at checkout. */
export const PAYMENT_METHOD_HINT: Record<StorePaymentMethodValue, string> = {
  FAMILY_ACCOUNT: 'Se carga a tu cuenta familiar.',
  CARD: 'Pagas ahora con tu tarjeta.',
  COUNTER: 'Pagas cuando retires tu pedido.',
};

/** Why checkout offers no payment method; a cart with a ticket can't be paid at pickup (STO-001-S10). */
export function noMethodsText(hasDigital: boolean): string {
  return hasDigital
    ? 'Las entradas digitales se pagan con tarjeta o cuenta familiar.'
    : 'No hay un método de pago disponible para ti en esta tienda.';
}

/** STO-001-S16: a card order that is still unpaid, and neither cancelled nor delivered, shows *Pagar* (BR .19). */
export function canPayOrder(o: BuyerOrderPayment): boolean {
  return (
    (o.paymentMethod ?? 'CARD') === 'CARD' &&
    (o.paymentStatus === 'PENDING' || o.paymentStatus === 'FAILED') &&
    o.status !== 'CANCELLED' &&
    o.status !== 'DELIVERED'
  );
}

/** "Para Ana", or "Para mí" for the caller's own lines (teachers and staff). */
export function forText(studentName: string | null | undefined): string {
  return studentName ? `Para ${studentName}` : 'Para mí';
}

/**
 * STO-001-S16 FR .18 / STO-001-S08: what happens next, from how each order is delivered and how it is paid.
 * A classroom order goes to the child's class; a pickup order is told when it is ready, at the pickup place.
 */
export function nextSteps(
  o: Required<Pick<BuyerOrderPayment, 'paymentStatus' | 'paymentMethod'>> & {
    deliveryMethod?: StoreDeliveryMethodValue | null;
    pickup?: { enabled: boolean; location?: string | null; hours?: string | null } | null;
  },
): string[] {
  const steps: string[] = [];
  if (o.deliveryMethod === 'DIGITAL') {
    // STO-001-S10: the codes show on the order; there is nothing to pick up.
    if (o.paymentStatus === 'PAID' || o.paymentMethod === 'FAMILY_ACCOUNT')
      steps.push('Tus entradas ya están listas: guarda los códigos.');
  } else if (o.deliveryMethod === 'CLASSROOM') {
    steps.push('Lo entregamos en su salón cuando esté listo.');
  } else if (o.pickup?.enabled) {
    const place = o.pickup.location?.trim() || 'la tienda';
    const hours = o.pickup.hours?.trim();
    steps.push(`Te avisaremos cuando esté listo para retirar en ${place}${hours ? ` (${hours})` : ''}.`);
  }
  if (o.paymentMethod === 'FAMILY_ACCOUNT')
    steps.push('Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.');
  else if (o.paymentMethod === 'COUNTER') steps.push('Pagas al retirarlo.');
  else if (o.paymentMethod === 'CARD' && o.paymentStatus === 'PAID') steps.push('Pagado con tarjeta.');
  return steps;
}

/** What the grouping reads of a cart line. */
export interface BuyableLine {
  studentId?: string | null;
  student?: { firstName: string } | null;
  variant?: { product?: { fulfillment?: string | null } | null } | null;
}

export interface LineGroup<T> {
  /** The child's id, or `FOR_ME`. */
  key: string;
  name: string | null;
  /** "Para Ana", "Para mí". */
  title: string;
  lines: T[];
}

/** The cart's lines by child, by first name, with "Para mí" last (STO-001-S08). */
export function groupByChild<T extends BuyableLine>(lines: readonly T[]): LineGroup<T>[] {
  const groups = new Map<string, LineGroup<T>>();
  for (const line of lines) {
    const key = line.studentId ?? FOR_ME;
    const name = line.student?.firstName ?? null;
    const group = groups.get(key) ?? { key, name, title: forText(name), lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.key === FOR_ME ? 1 : b.key === FOR_ME ? -1 : (a.name ?? '').localeCompare(b.name ?? ''),
  );
}

const isTicket = (line: BuyableLine) => isDigitalProduct(line.variant?.product);

/** STO-001-S10: who the digital orders are for; they take no delivery choice. */
export function digitalGroups<T extends BuyableLine>(lines: readonly T[]): LineGroup<T>[] {
  return groupByChild(lines.filter(isTicket));
}

type PhysicalDelivery = Exclude<StoreDeliveryMethodValue, 'DIGITAL'>;

export interface DeliveryGroup {
  key: string;
  /** What checkout sends: null for "Para mí". */
  studentId: string | null;
  title: string;
  /** Those the store offers this child; none blocks the checkout until their lines go. */
  methods: PhysicalDelivery[];
  /** The one picked, or the first offered (classroom, when it is). */
  method: PhysicalDelivery | null;
  labels: Record<PhysicalDelivery, string>;
  /** Shown when there is no method. */
  blocked: string;
}

/**
 * STO-001-S08 FR .17 / BR .13: one delivery choice per child in the cart (and "Para mí"), among the methods the
 * store offers that child. The digital lines are their own order and take none (STO-001-S10 BR .16).
 */
export function deliveryGroups(
  lines: readonly BuyableLine[],
  options: StoreCheckoutOptionsData | null | undefined,
  picked: Readonly<Record<string, StoreDeliveryMethodValue>>,
): DeliveryGroup[] {
  const hours = options?.pickupHours?.trim();
  const place = [options?.pickupLocation?.trim(), hours ? `(${hours})` : ''].filter(Boolean).join(' ');
  return groupByChild(lines.filter((l) => !isTicket(l))).map(({ key, name, title }) => {
    const child = options?.children.find((c) => c.id === key);
    const offered = key === FOR_ME ? (options?.selfDeliveryMethods ?? []) : (child?.deliveryMethods ?? []);
    const methods = offered.filter((m): m is PhysicalDelivery => m === 'CLASSROOM' || m === 'PICKUP');
    return {
      key,
      studentId: key === FOR_ME ? null : key,
      title,
      methods,
      method: methods.find((m) => m === picked[key]) ?? methods[0] ?? null,
      labels: {
        CLASSROOM: `En su salón · ${child?.classGroupName ?? ''}`,
        PICKUP: `Retiro en la tienda${place ? ` · ${place}` : ''}`,
      },
      blocked: `Retiro en la tienda no está disponible para ${key === FOR_ME ? 'ti' : (name ?? 'este estudiante')}`,
    };
  });
}
