import { sendEmail, storeOrderCancelledEmail, storeOrderReadyEmail } from '@/auth';
import { buildAppLink, personName } from '@/shared';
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
  const store = school.storeSettings.name.trim() || 'la tienda';
  const title = `Pedido nuevo en ${store}`;
  const message = `${formatOrderNumber(order.number)} · ${articles} ${articles === 1 ? 'artículo' : 'artículos'} · ${money(Number(order.total), school.currencyCode)}`;
  const link = notificationLink('/store/manage', school.organizationId);

  for (const manager of school.storeManagers) {
    await db.notification.create({
      data: {
        recipientId: manager.userId,
        type: STORE_ORDER_NEW,
        title,
        message,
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

type BuyerDeps = {
  push?: Push;
  /** Defaults to the shared Resend sender. */
  email?: (message: { to: string; subject: string; html: string; text?: string }) => Promise<unknown>;
};

const BUYER_ORDER = {
  id: true,
  number: true,
  pickupCode: true,
  cancelReason: true,
  user: { select: { id: true, email: true, name: true, firstName: true, lastName: true } },
  school: {
    select: {
      name: true,
      slug: true,
      organizationId: true,
      storeSettings: { select: { name: true, pickupLocation: true, pickupHours: true } },
    },
  },
} as const;

/** One in-app notification for the buyer, then a push and an email that each fail on their own. */
async function notifyBuyer(
  db: Db,
  orderId: string,
  type: string,
  compose: (o: NonNullable<Awaited<ReturnType<typeof readBuyerOrder>>>, store: string) => {
    title: string;
    message: string;
    email: { subject: string; html: string; text?: string };
  },
  deps: BuyerDeps,
): Promise<boolean> {
  const order = await readBuyerOrder(db, orderId);
  if (!order) return false;
  const { school } = order;
  const store = school.storeSettings?.name.trim() || 'la tienda';
  const { title, message, email } = compose(order, store);
  const path = school.slug ? `/store/${school.slug}/orders/${order.id}` : '/store';
  await db.notification.create({
    data: {
      recipientId: order.user.id,
      type,
      title,
      message,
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
  if (order.user.email) {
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

/** STO-001-S04 FR .11: tells the buyer the order is ready for pickup, with the code. */
export function notifyStoreOrderReady(db: Db, orderId: string, deps: BuyerDeps = {}): Promise<boolean> {
  return notifyBuyer(
    db,
    orderId,
    STORE_ORDER_READY,
    (order, store) => {
      const label = formatOrderNumber(order.number);
      const settings = order.school.storeSettings;
      const place = [settings?.pickupLocation?.trim(), settings?.pickupHours?.trim()].filter(Boolean).join(' · ');
      const title = `Tu pedido ${label} está listo`;
      const message = `${place ? `Retíralo en ${place}` : 'Retíralo en la tienda'}. Código de retiro: ${order.pickupCode}`;
      const mail = storeOrderReadyEmail({
        buyerName: personName(order.user),
        orderNumber: label,
        storeName: store,
        pickup: place || null,
        pickupCode: order.pickupCode,
        link: buyerLink(order),
        schoolName: order.school.name,
      });
      return { title, message, email: mail };
    },
    deps,
  );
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
      return {
        title: `Pedido ${label} cancelado`,
        message: `Motivo: ${reason}. El inventario volvió a la tienda.`,
        email: mail,
      };
    },
    deps,
  );
}
