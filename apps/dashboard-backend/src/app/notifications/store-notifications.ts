import {
  sendEmail,
  storeOrderCancelledEmail,
  storeOrderReadyEmail,
  storeReopenedEmail,
  storeTicketsEmail,
  storeTicketsVoidedEmail,
} from '@/auth';
import { buildAppLink, personName } from '@/shared';
import { notificationContent, NotificationParams, NotificationRefund } from '@/shared/notification-texts';
import { formatOrderNumber } from '../store/store-orders';
import { PrismaService } from '../prisma.service';
import type { PushService } from '../push/push.service';
import { notificationLink } from './parent-notifications';

/** STO-001-S03 FR .11: a new order arrived at a store the user manages. */
export const STORE_ORDER_NEW = 'STORE_ORDER_NEW';

type Db = Pick<PrismaService, 'notification' | 'storeOrder'>;
type Push = Pick<PushService, 'sendToUser'>;

/** STO-001-S04 FR .11: the buyer's order is ready, with the pickup code. */
export const STORE_ORDER_READY = 'STORE_ORDER_READY';
/** STO-001-S04 FR .11: the school cancelled the buyer's order, with the reason. */
export const STORE_ORDER_CANCELLED = 'STORE_ORDER_CANCELLED';

/** "$12.50", or "12.50 PAB" for a school that doesn't bill in dollars. */
function money(amount: number, currencyCode: string | null | undefined): string {
  const fixed = amount.toFixed(2);
  return !currencyCode || currencyCode === 'USD' ? `$${fixed}` : `${fixed} ${currencyCode}`;
}

/**
 * Tells each manager of the order's school that it arrived, when the store's `notifyManagers` is on:
 * one in-app `Notification` per manager, plus a push where the push service is available. Never names the child
 * (FRD §8). Admins aren't notified (they have the badge). Returns how many managers were notified.
 */
export async function notifyStoreOrderNew(db: Db, orderId: string, push?: Push): Promise<number> {
  const order = await db.storeOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      total: true,
      items: { select: { quantity: true } },
      school: {
        select: {
          id: true,
          organizationId: true,
          currencyCode: true,
          storeSettings: { select: { name: true, notifyManagers: true } },
          storeManagers: { select: { userId: true } },
        },
      },
    },
  });
  if (!order) return 0;
  const { school } = order;
  if (!school.storeSettings?.notifyManagers || school.storeManagers.length === 0) return 0;

  const articles = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const content = notificationContent(STORE_ORDER_NEW, {
    store: school.storeSettings.name.trim() || null,
    order: formatOrderNumber(order.number),
    items: articles,
    total: { amount: Number(order.total), currencyCode: school.currencyCode ?? null },
  });
  const { title, message } = content;
  const link = notificationLink('/store/manage', school.organizationId);

  for (const manager of school.storeManagers) {
    await db.notification.create({
      data: {
        recipientId: manager.userId,
        ...content,
        relatedId: order.id,
        organizationId: school.organizationId,
        link,
      },
    });
    // Fire and forget: a push that fails never undoes the notification.
    void push
      ?.sendToUser(manager.userId, {
        title,
        body: message,
        urgency: 'ROUTINE',
        data: {
          type: STORE_ORDER_NEW,
          entityId: order.id,
          organizationId: school.organizationId,
          deepLink: buildAppLink('/store/manage', { organizationId: school.organizationId }),
        },
      })
      ?.catch(() => undefined);
  }
  return school.storeManagers.length;
}

/** STO-001-S16 BR .10: the buyer cancelled their own order. In-app only, for the store's managers. */
export const STORE_ORDER_CANCELLED_BY_BUYER = 'STORE_ORDER_CANCELLED_BY_BUYER';

/**
 * Tells each manager of the order's school that the family cancelled it, under the same gate as a new order
 * (`notifyManagers`). In-app only: no push, no email, and the buyer isn't told of their own cancel.
 * Returns how many managers were notified.
 */
export async function notifyStoreOrderCancelledByBuyer(db: Db, orderId: string): Promise<number> {
  const order = await db.storeOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      school: {
        select: {
          organizationId: true,
          storeSettings: { select: { name: true, notifyManagers: true } },
          storeManagers: { select: { userId: true } },
        },
      },
    },
  });
  if (!order) return 0;
  const { school } = order;
  if (!school.storeSettings?.notifyManagers || school.storeManagers.length === 0) return 0;
  const content = notificationContent(STORE_ORDER_CANCELLED_BY_BUYER, {
    store: school.storeSettings.name.trim() || null,
    order: formatOrderNumber(order.number),
  });
  const link = notificationLink('/store/manage', school.organizationId);
  for (const manager of school.storeManagers) {
    await db.notification.create({
      data: {
        recipientId: manager.userId,
        ...content,
        relatedId: order.id,
        organizationId: school.organizationId,
        link,
      },
    });
  }
  return school.storeManagers.length;
}

type BuyerDeps = {
  push?: Push;
  /** Defaults to the shared Resend sender. */
  email?: (message: { to: string; subject: string; html: string; text?: string }) => Promise<unknown>;
};

const BUYER_ORDER = {
  id: true,
  number: true,
  pickupCode: true,
  deliveryMethod: true,
  classGroupName: true,
  student: { select: { firstName: true } },
  cancelReason: true,
  total: true,
  paymentMethod: true,
  paymentStatus: true,
  items: {
    select: {
      product: { select: { name: true, eventAt: true } },
      tickets: { select: { code: true }, orderBy: { code: 'asc' as const } },
    },
  },
  user: { select: { id: true, email: true, name: true, firstName: true, lastName: true } },
  school: {
    select: {
      name: true,
      slug: true,
      organizationId: true,
      timezone: true,
      currencyCode: true,
      storeSettings: { select: { name: true, pickupLocation: true, pickupHours: true } },
    },
  },
} as const;

type BuyerType = 'STORE_ORDER_READY' | 'STORE_ORDER_CANCELLED' | 'STORE_TICKETS_READY' | 'STORE_TICKETS_VOIDED';

/** One in-app notification for the buyer, then a push and an email that each fail on their own. */
async function notifyBuyer<T extends BuyerType>(
  db: Db,
  orderId: string,
  type: T,
  compose: (o: NonNullable<Awaited<ReturnType<typeof readBuyerOrder>>>, store: string) => {
    params: NotificationParams[T];
    /** No email: the notice is in-app and push only. */
    email?: { subject: string; html: string; text?: string };
  },
  deps: BuyerDeps,
): Promise<boolean> {
  const order = await readBuyerOrder(db, orderId);
  if (!order) return false;
  const { school } = order;
  const store = school.storeSettings?.name.trim() || 'la tienda';
  const { params, email } = compose(order, store);
  const content = notificationContent(type, params);
  const { title, message } = content;
  const path = school.slug ? `/store/${school.slug}/orders/${order.id}` : '/store';
  await db.notification.create({
    data: {
      recipientId: order.user.id,
      ...content,
      relatedId: order.id,
      organizationId: school.organizationId,
      link: notificationLink(path, school.organizationId),
    },
  });
  // Push and email never undo the notification or each other; neither logs the recipient.
  void deps.push
    ?.sendToUser(order.user.id, {
      title,
      body: message,
      urgency: 'ROUTINE',
      data: {
        type,
        entityId: order.id,
        organizationId: school.organizationId,
        deepLink: buildAppLink(path, { organizationId: school.organizationId }),
      },
    })
    ?.catch(() => undefined);
  if (order.user.email && email) {
    try {
      await (deps.email ?? sendEmail)({ to: order.user.email, ...email });
    } catch {
      // The notification stands; `sendEmail` has already logged without personal data.
    }
  }
  return true;
}

function readBuyerOrder(db: Db, orderId: string) {
  return db.storeOrder.findUnique({ where: { id: orderId }, select: BUYER_ORDER });
}

function buyerLink(order: { id: string; school: { slug: string | null; organizationId: string } }): string {
  const path = order.school.slug ? `/store/${order.school.slug}/orders/${order.id}` : '/store';
  return buildAppLink(path, { organizationId: order.school.organizationId });
}

/** STO-001-S04 FR .11: tells the buyer the order is ready for pickup, with the code (S08: or going to the classroom). */
export function notifyStoreOrderReady(db: Db, orderId: string, deps: BuyerDeps = {}): Promise<boolean> {
  return notifyBuyer(
    db,
    orderId,
    STORE_ORDER_READY,
    (order, store) => {
      const label = formatOrderNumber(order.number);
      if (order.deliveryMethod === 'CLASSROOM') {
        // S08 FR .11: it goes to the child's classroom; there is no pickup code for the buyer.
        const child = order.student?.firstName ?? null;
        const group = order.classGroupName || null;
        const mail = storeOrderReadyEmail({
          buyerName: personName(order.user),
          orderNumber: label,
          storeName: store,
          pickup: null,
          pickupCode: order.pickupCode,
          classroom: { child: child ?? 'tu hijo', group },
          link: buyerLink(order),
          schoolName: order.school.name,
        });
        return { params: { delivery: 'CLASSROOM', order: label, child, group }, email: mail };
      }
      const settings = order.school.storeSettings;
      const place = [settings?.pickupLocation?.trim(), settings?.pickupHours?.trim()].filter(Boolean).join(' · ') || null;
      const mail = storeOrderReadyEmail({
        buyerName: personName(order.user),
        orderNumber: label,
        storeName: store,
        pickup: place,
        pickupCode: order.pickupCode,
        link: buyerLink(order),
        schoolName: order.school.name,
      });
      return { params: { delivery: 'PICKUP', order: label, place, code: order.pickupCode }, email: mail };
    },
    deps,
  );
}

/** STO-001-S10 BR .17: the buyer's ticket codes were issued. */
export const STORE_TICKETS_READY = 'STORE_TICKETS_READY';

/** STO-001-S20 BR .10, .17: the school cancelled the buyer's ticket order; its codes no longer work. */
export const STORE_TICKETS_VOIDED = 'STORE_TICKETS_VOIDED';

const productNames = (order: { items: { product: { name: string } | null }[] }): string[] => [
  ...new Set(order.items.map((i) => i.product?.name).filter((n): n is string => !!n)),
];

/** "sábado, 20 de diciembre de 2026, 7:00 p. m." on the school's wall clock. */
function eventDateText(at: Date, timezone: string | null | undefined): string {
  return new Intl.DateTimeFormat('es', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone || 'America/Panama',
  }).format(at);
}

/**
 * STO-001-S10 / S20 FR .22: tells the buyer their ticket codes are ready: in-app and push linking to the order, and
 * an email "Tus entradas de {producto}" with the event date and each code printed large.
 */
export function notifyStoreTicketsReady(
  db: Db,
  orderId: string,
  push?: Push,
  email?: BuyerDeps['email'],
): Promise<boolean> {
  return notifyBuyer(
    db,
    orderId,
    STORE_TICKETS_READY,
    (order, store) => {
      const names = productNames(order);
      const events = order.items.map((i) => i.product?.eventAt).filter((d): d is Date => !!d);
      const first = events.length ? new Date(Math.min(...events.map((d) => d.getTime()))) : null;
      const mail = storeTicketsEmail({
        buyerName: personName(order.user),
        orderNumber: formatOrderNumber(order.number),
        storeName: store,
        productName: names.join(', '),
        eventDate: first ? eventDateText(first, order.school.timezone) : null,
        codes: order.items.flatMap((i) => i.tickets.map((t) => t.code)),
        link: buyerLink(order),
        schoolName: order.school.name,
      });
      return { params: { products: names }, email: mail };
    },
    { push, email },
  );
}

/**
 * STO-001-S20: tells the buyer a ticket order was cancelled and its codes void: in-app, push and email, with the
 * reason and how the money comes back. Replaces the generic cancel notice, which says the stock went back to the
 * store. `credited` is what became saldo a favor (family account, paid).
 */
export function notifyStoreTicketsVoided(
  db: Db,
  orderId: string,
  deps: BuyerDeps & { credited?: number } = {},
): Promise<boolean> {
  return notifyBuyer(
    db,
    orderId,
    STORE_TICKETS_VOIDED,
    (order, store) => {
      const label = formatOrderNumber(order.number);
      const reason = order.cancelReason ?? '';
      const currency = order.school.currencyCode;
      const paid = ticketRefund(order.paymentMethod, order.paymentStatus, Number(order.total), deps.credited ?? 0, currency);
      const names = productNames(order);
      const mail = storeTicketsVoidedEmail({
        buyerName: personName(order.user),
        orderNumber: label,
        storeName: store,
        productName: names.join(', '),
        reason,
        refund: ticketRefundLine(order.paymentMethod, order.paymentStatus, Number(order.total), deps.credited ?? 0, currency),
        codes: order.items.flatMap((i) => i.tickets.map((t) => t.code)),
        link: buyerLink(order),
        schoolName: order.school.name,
      });
      return { params: { order: label, products: names, reason, refund: paid }, email: mail };
    },
    deps,
  );
}

/** STO-001-S20: how a cancelled ticket order's money comes back, by how it was paid. */
function ticketRefund(
  method: string,
  paymentStatus: string,
  total: number,
  credited: number,
  currencyCode: string | null | undefined,
): NotificationRefund {
  const currency = currencyCode ?? null;
  if (method === 'FAMILY_ACCOUNT') {
    return credited > 0 ? { kind: 'CREDIT', amount: credited, currencyCode: currency } : { kind: 'CHARGE_REMOVED' };
  }
  return paymentStatus === 'REFUNDED' ? { kind: 'CARD', amount: total, currencyCode: currency } : { kind: 'NONE' };
}

/** The same as an email's line. */
export function ticketRefundLine(
  method: string,
  paymentStatus: string,
  total: number,
  credited: number,
  currencyCode: string | null | undefined,
): string {
  const refund = ticketRefund(method, paymentStatus, total, credited, currencyCode);
  switch (refund.kind) {
    case 'CREDIT':
      return `${money(refund.amount, currencyCode)} quedan como saldo a favor en la cuenta familiar.`;
    case 'CARD':
      return `Devolvemos ${money(refund.amount, currencyCode)} a la tarjeta.`;
    case 'CHARGE_REMOVED':
      return 'Quitamos el cargo de la cuenta familiar.';
    default:
      return 'No se hizo ningún cobro.';
  }
}

/** STO-001-S04 FR .11: tells the buyer the order was cancelled, with the manager's reason. */
export function notifyStoreOrderCancelled(db: Db, orderId: string, deps: BuyerDeps = {}): Promise<boolean> {
  return notifyBuyer(
    db,
    orderId,
    STORE_ORDER_CANCELLED,
    (order, store) => {
      const label = formatOrderNumber(order.number);
      const reason = order.cancelReason ?? '';
      const mail = storeOrderCancelledEmail({
        buyerName: personName(order.user),
        orderNumber: label,
        storeName: store,
        reason,
        link: buyerLink(order),
        schoolName: order.school.name,
      });
      return { params: { order: label, reason }, email: mail };
    },
    deps,
  );
}

/** STO-001-S07 BR .6: a paused store opened again; sent once to each subscriber. */
export const STORE_REOPENED = 'STORE_REOPENED';

type ReopenDb = Pick<PrismaService, 'notification' | 'school' | 'storeReopenSubscription'>;

/**
 * STO-001-S07 BR .6: tells everyone who asked to be told that the store opened (in-app, push and email), then
 * the subscriptions are gone, so a later pause needs a new one. The subscriptions are deleted first: a failure
 * afterwards never sends a second notice. Push and email fail on their own and never undo the in-app notice;
 * one subscriber failing never stops the others. Returns how many subscribers were notified in-app.
 */
export async function notifyStoreReopened(db: ReopenDb, schoolId: string, deps: BuyerDeps = {}): Promise<number> {
  const subscriptions = await db.storeReopenSubscription.findMany({
    where: { schoolId },
    select: {
      id: true,
      user: { select: { id: true, email: true, name: true, firstName: true, lastName: true } },
    },
  });
  if (subscriptions.length === 0) return 0;
  await db.storeReopenSubscription.deleteMany({ where: { id: { in: subscriptions.map((s) => s.id) } } });
  const school = await db.school.findUnique({
    where: { id: schoolId },
    select: { name: true, slug: true, organizationId: true, storeSettings: { select: { name: true } } },
  });
  if (!school) return 0;
  const store = school.storeSettings?.name.trim() || school.name;
  const content = notificationContent(STORE_REOPENED, { store });
  const { title, message } = content;
  const path = school.slug ? `/store/${school.slug}` : '/store';
  const link = notificationLink(path, school.organizationId);
  let notified = 0;
  for (const { user } of subscriptions) {
    try {
      await db.notification.create({
        data: {
          recipientId: user.id,
          ...content,
          relatedId: schoolId,
          organizationId: school.organizationId,
          link,
        },
      });
      notified++;
    } catch {
      continue;
    }
    void deps.push
      ?.sendToUser(user.id, {
        title,
        body: message,
        urgency: 'ROUTINE',
        data: {
          type: STORE_REOPENED,
          entityId: schoolId,
          organizationId: school.organizationId,
          deepLink: buildAppLink(path, { organizationId: school.organizationId }),
        },
      })
      ?.catch(() => undefined);
    if (user.email) {
      try {
        const mail = storeReopenedEmail({
          buyerName: personName(user),
          storeName: store,
          link: buildAppLink(path, { organizationId: school.organizationId }),
          schoolName: school.name,
        });
        await (deps.email ?? sendEmail)({ to: user.email, ...mail });
      } catch {
        // The notification stands; `sendEmail` has already logged without personal data.
      }
    }
  }
  return notified;
}
