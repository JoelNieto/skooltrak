import { buildAppLink } from '@/shared';
import { PrismaService } from '../prisma.service';
import type { PushService } from '../push/push.service';
import { notificationLink } from './parent-notifications';

/** STO-001-S03 FR .11: a new order arrived at a store the user manages. */
export const STORE_ORDER_NEW = 'STORE_ORDER_NEW';

type Db = Pick<PrismaService, 'notification' | 'storeOrder'>;
type Push = Pick<PushService, 'sendToUser'>;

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
  const message = `${articles} ${articles === 1 ? 'artículo' : 'artículos'} · ${money(Number(order.total), school.currencyCode)}`;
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
