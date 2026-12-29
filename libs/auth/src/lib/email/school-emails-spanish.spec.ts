import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared', () => ({ appBaseUrl: () => 'https://app.skooltrak.test' }));

import {
  confirmationReminderEmail,
  gradePublishedEmail,
  storeOrderCancelledEmail,
  storeOrderReadyEmail,
  storeReopenedEmail,
  storeTicketsEmail,
  storeTicketsVoidedEmail,
} from './templates';

/**
 * LOC-001-S08: the Spanish grade, reminder and store emails as they were before there was an English version.
 * The snapshot was written by the code of that time, with the values the senders built then, so a change in it
 * is a change in what Spanish readers get.
 */
const LINK = 'https://app.skooltrak.test/page?organizationId=org-1&a=b';
const SCHOOL = 'Colegio <San> "Andrés" & Co';
const STORE = 'Tienda <Norte> & Co';

const es = { language: 'es' as const };
const grade = { ...es, studentName: 'Lucía Herrera Pinzón', courseName: 'Matemáticas <7>', gradeTitle: 'Prueba "1"', link: LINK };
const reminder = { ...es, name: 'Paula Díaz', channel: 'Avisos <7°A>', publishedAt: new Date('2026-11-25T12:00:00Z'), url: LINK };
const order = { ...es, buyerName: 'Ana <b> Pérez', orderNumber: 'T-0007', storeName: STORE, link: LINK, schoolName: SCHOOL };
const ready = { ...order, pickupCode: '4821', pickup: null };
/** 7 p. m. of December 20 in Panama. */
const EVENT = new Date('2026-12-21T00:00:00Z');
const tickets = { ...order, productName: 'Entrada <E2E>', codes: ['ABCD2345'], eventAt: null, timeZone: 'America/Panama' };
const voided = { ...order, productName: 'Entrada <E2E>', reason: 'La familia <no> asistirá', codes: ['ABCD2345', 'WXYZ6789'] };
const money = (kind: 'CREDIT' | 'CARD', amount: number) => ({ kind, amount, currencyCode: 'USD' });

const emails = {
  'grade with a school': () => gradePublishedEmail({ ...grade, schoolName: SCHOOL }),
  'grade without a school': () => gradePublishedEmail(grade),
  'reminder': () => confirmationReminderEmail(reminder),
  'reminder with a school': () => confirmationReminderEmail({ ...reminder, schoolName: SCHOOL }),
  'ready, pickup with a place': () => storeOrderReadyEmail({ ...ready, pickup: 'Biblioteca · 7:30 a 9:00' }),
  'ready, pickup without a place': () => storeOrderReadyEmail(ready),
  'ready, pickup without a store name': () => storeOrderReadyEmail({ ...ready, storeName: null }),
  'ready, classroom with a group': () => storeOrderReadyEmail({ ...ready, classroom: { child: 'Luis', group: '7°A' } }),
  'ready, classroom without a group': () => storeOrderReadyEmail({ ...ready, classroom: { child: 'Luis', group: null } }),
  'ready, classroom without a child': () => storeOrderReadyEmail({ ...ready, classroom: { child: null, group: null } }),
  'cancelled': () => storeOrderCancelledEmail({ ...order, reason: 'Talla <equivocada>' }),
  'tickets, one code without an event': () => storeTicketsEmail(tickets),
  'tickets, one code with an event': () => storeTicketsEmail({ ...tickets, eventAt: EVENT }),
  'tickets, several codes without an event': () => storeTicketsEmail({ ...tickets, codes: ['ABCD2345', 'WXYZ6789'] }),
  'tickets, several codes with an event': () =>
    storeTicketsEmail({ ...tickets, codes: ['ABCD2345', 'WXYZ6789'], eventAt: EVENT }),
  'voided, credit': () => storeTicketsVoidedEmail({ ...voided, refund: money('CREDIT', 7.5) }),
  'voided, card': () => storeTicketsVoidedEmail({ ...voided, refund: money('CARD', 10) }),
  'voided, card of a thousand or more': () => storeTicketsVoidedEmail({ ...voided, refund: money('CARD', 1250) }),
  'voided, charge removed': () => storeTicketsVoidedEmail({ ...voided, refund: { kind: 'CHARGE_REMOVED' } }),
  'voided, no charge': () => storeTicketsVoidedEmail({ ...voided, refund: { kind: 'NONE' } }),
  'reopened': () => storeReopenedEmail({ ...es, buyerName: order.buyerName, storeName: STORE, link: LINK, schoolName: SCHOOL }),
};

/** What S08 changed on purpose, as the snapshot still has it and as it is now. */
const eventTime = {
  was: 'domingo, 20 de diciembre de 2026, 19:00',
  now: 'domingo, 20 de diciembre de 2026, 7:00\u00a0p.\u00a0m.',
};
const CHANGED: Record<string, { was: string; now: string }> = {
  'tickets, one code with an event': eventTime,
  'tickets, several codes with an event': eventTime,
  'voided, card of a thousand or more': { was: '$1250.00', now: '$1,250.00' },
};

describe('the Spanish school emails', () => {
  it.each(Object.entries(emails))('%s is as it was', (name, render) => {
    const email = render();
    const { subject } = email;
    let { html, text } = email;
    const change = CHANGED[name];
    if (change) {
      for (const part of [html, text]) {
        expect(part).toContain(change.now);
        expect(part).not.toContain(change.was);
      }
      html = html.replace(change.now, change.was);
      text = text.replace(change.now, change.was);
    }
    expect({ subject, html, text }).toMatchSnapshot();
  });
});
