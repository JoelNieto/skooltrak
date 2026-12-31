import type { StoreCheckoutOptionsData } from './store';
import type { FormatLanguage } from './formats';
import {
  forText,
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

/**
 * The wording of this file in both languages (LOC-001-S14). Every helper takes the language last and writes Spanish
 * without it, as the family app still reads.
 */
const WORDS = {
  es: {
    paymentFailed: 'El pago no se completó. Puedes intentarlo de nuevo desde tu pedido.',
    hint: {
      FAMILY_ACCOUNT: 'Se carga a tu cuenta familiar.',
      CARD: 'Pagas ahora con tu tarjeta.',
      COUNTER: 'Pagas cuando retires tu pedido.',
    },
    digitalMethods: 'Las entradas digitales se pagan con tarjeta o cuenta familiar.',
    noMethods: 'No hay un método de pago disponible para ti en esta tienda.',
    ticketsReady: 'Tus entradas ya están listas: guarda los códigos.',
    toClassroom: 'Lo entregamos en su salón cuando esté listo.',
    willTell: (place: string, hours: string | undefined) =>
      `Te avisaremos cuando esté listo para retirar en ${place}${hours ? ` (${hours})` : ''}.`,
    theStore: 'la tienda',
    charged: 'Se cargó a tu cuenta familiar. Puedes pagarlo desde Estado de cuenta.',
    payOnPickup: 'Pagas al retirarlo.',
    paidByCard: 'Pagado con tarjeta.',
    inClassroom: (group: string) => `En su salón · ${group}`,
    storePickup: (place: string) => `Retiro en la tienda${place ? ` · ${place}` : ''}`,
    blocked: (name: string | null) => `Retiro en la tienda no está disponible para ${name ?? 'este estudiante'}`,
    blockedForMe: 'Retiro en la tienda no está disponible para ti',
  },
  en: {
    paymentFailed: 'The payment didn’t go through. You can try again from your order.',
    hint: {
      FAMILY_ACCOUNT: 'It’s charged to your family account.',
      CARD: 'You pay now with your card.',
      COUNTER: 'You pay when you pick up your order.',
    },
    digitalMethods: 'Digital tickets are paid by card or family account.',
    noMethods: 'There’s no payment method for you in this store.',
    ticketsReady: 'Your tickets are ready: save the codes.',
    toClassroom: 'We’ll deliver it to their classroom when it’s ready.',
    willTell: (place: string, hours: string | undefined) =>
      `We’ll tell you when it’s ready for pickup at ${place}${hours ? ` (${hours})` : ''}.`,
    theStore: 'the store',
    charged: 'It was charged to your family account. You can pay it from Account statement.',
    payOnPickup: 'You pay when you pick it up.',
    paidByCard: 'Paid by card.',
    inClassroom: (group: string) => `To their classroom · ${group}`,
    storePickup: (place: string) => `Pickup at the store${place ? ` · ${place}` : ''}`,
    blocked: (name: string | null) => `Pickup at the store isn’t available for ${name ?? 'this student'}`,
    blockedForMe: 'Pickup at the store isn’t available for you',
  },
};

export const PAYMENT_FAILED_TEXT = WORDS.es.paymentFailed;

export function paymentFailedText(language: FormatLanguage = 'es'): string {
  return WORDS[language].paymentFailed;
}

/** What the buyer is told about each method at checkout. */
export const PAYMENT_METHOD_HINT: Record<StorePaymentMethodValue, string> = WORDS.es.hint;

export function paymentMethodHint(method: StorePaymentMethodValue, language: FormatLanguage = 'es'): string {
  return WORDS[language].hint[method];
}

/** Why checkout offers no payment method; a cart with a ticket can't be paid at pickup (STO-001-S10). */
export function noMethodsText(hasDigital: boolean, language: FormatLanguage = 'es'): string {
  return hasDigital ? WORDS[language].digitalMethods : WORDS[language].noMethods;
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

/**
 * STO-001-S16 FR .18 / STO-001-S08: what happens next, from how each order is delivered and how it is paid.
 * A classroom order goes to the child's class; a pickup order is told when it is ready, at the pickup place.
 */
export function nextSteps(
  o: Required<Pick<BuyerOrderPayment, 'paymentStatus' | 'paymentMethod'>> & {
    deliveryMethod?: StoreDeliveryMethodValue | null;
    pickup?: { enabled: boolean; location?: string | null; hours?: string | null } | null;
  },
  language: FormatLanguage = 'es',
): string[] {
  const words = WORDS[language];
  const steps: string[] = [];
  if (o.deliveryMethod === 'DIGITAL') {
    // STO-001-S10: the codes show on the order; there is nothing to pick up.
    if (o.paymentStatus === 'PAID' || o.paymentMethod === 'FAMILY_ACCOUNT')
      steps.push(words.ticketsReady);
  } else if (o.deliveryMethod === 'CLASSROOM') {
    steps.push(words.toClassroom);
  } else if (o.pickup?.enabled) {
    steps.push(words.willTell(o.pickup.location?.trim() || words.theStore, o.pickup.hours?.trim()));
  }
  if (o.paymentMethod === 'FAMILY_ACCOUNT') steps.push(words.charged);
  else if (o.paymentMethod === 'COUNTER') steps.push(words.payOnPickup);
  else if (o.paymentMethod === 'CARD' && o.paymentStatus === 'PAID') steps.push(words.paidByCard);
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
export function groupByChild<T extends BuyableLine>(
  lines: readonly T[],
  language: FormatLanguage = 'es',
): LineGroup<T>[] {
  const groups = new Map<string, LineGroup<T>>();
  for (const line of lines) {
    const key = line.studentId ?? FOR_ME;
    const name = line.student?.firstName ?? null;
    const group = groups.get(key) ?? { key, name, title: forText(name, language), lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.key === FOR_ME ? 1 : b.key === FOR_ME ? -1 : (a.name ?? '').localeCompare(b.name ?? ''),
  );
}

const isTicket = (line: BuyableLine) => isDigitalProduct(line.variant?.product);

/** STO-001-S10: who the digital orders are for; they take no delivery choice. */
export function digitalGroups<T extends BuyableLine>(
  lines: readonly T[],
  language: FormatLanguage = 'es',
): LineGroup<T>[] {
  return groupByChild(lines.filter(isTicket), language);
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
  language: FormatLanguage = 'es',
): DeliveryGroup[] {
  const words = WORDS[language];
  const hours = options?.pickupHours?.trim();
  const place = [options?.pickupLocation?.trim(), hours ? `(${hours})` : ''].filter(Boolean).join(' ');
  return groupByChild(lines.filter((l) => !isTicket(l)), language).map(({ key, name, title }) => {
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
        CLASSROOM: words.inClassroom(child?.classGroupName ?? ''),
        PICKUP: words.storePickup(place),
      },
      blocked: key === FOR_ME ? words.blockedForMe : words.blocked(name),
    };
  });
}
