import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared', () => ({ appBaseUrl: () => 'https://app.skooltrak.test' }));

import type { NotificationRefund } from '@/shared/notification-texts';
import type { Language } from '../language/language';
import type { RenderedEmail } from './render-email';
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
 * LOC-001-S08: the grade, reminder and store emails in both languages. The Spanish wording is held by
 * `school-emails-spanish.spec.ts`; the English one is written out here, so no Spanish can slip into it.
 * What a person or a school typed has Spanish in it on purpose: it goes in as written (BR-LOC-001.8).
 */
const LINK = 'https://app.skooltrak.test/page';
const SCHOOL = 'Colegio Ñandú <A>';
const STORE = 'Librería <Ñ> & Co';
const STUDENT = 'Lucía Herrera';
const COURSE = 'Matemáticas <7>';
const TITLE = 'Examen «uno»';
const CHANNEL = 'Avisos <7°A>';
const CHILD = 'Ángel <b>';
const GROUP = '7°A';
const PLACE = 'Biblioteca · 7:30 a 9:00';
const PRODUCT = 'Función <Navideña>';
const REASON = 'Se agotó <todo>';

/** The plain text of an email: its lines without the blank ones, the link and the footer. */
const lines = (m: RenderedEmail) => m.text.split('\n').filter(Boolean);
const preheader = (m: RenderedEmail) => /mso-hide:all;">(.*?)&#8199;/.exec(m.html)?.[1];
const FOOTER = ['—'];
const onBehalf = `Sent by Skooltrak on behalf of ${SCHOOL}.`;

const order = (language: Language) => ({
  language,
  buyerName: 'María <José> Pérez',
  orderNumber: 'T-0007',
  storeName: STORE,
  link: LINK,
  schoolName: SCHOOL,
});
const placed = `You received this email because you placed an order at ${STORE}.`;

const grade = (language: Language, schoolName: string | null = SCHOOL) =>
  gradePublishedEmail({ language, studentName: STUDENT, courseName: COURSE, gradeTitle: TITLE, link: LINK, schoolName });
const reminder = (language: Language) =>
  confirmationReminderEmail({
    language,
    name: 'Íñigo Díaz',
    channel: CHANNEL,
    // 8 p.m. of November 25 in Panama, already the 26th in UTC.
    publishedAt: new Date('2026-11-26T01:00:00Z'),
    url: LINK,
  });
const pickup = (language: Language, place: string | null = PLACE, storeName: string | null = STORE) =>
  storeOrderReadyEmail({ ...order(language), storeName, pickup: place, pickupCode: '4821' });
const classroom = (language: Language, child: string | null, group: string | null, storeName: string | null = STORE) =>
  storeOrderReadyEmail({ ...order(language), storeName, pickup: null, pickupCode: '4821', classroom: { child, group } });
const cancelled = (language: Language) => storeOrderCancelledEmail({ ...order(language), reason: REASON });
const tickets = (language: Language, codes: string[], eventAt: Date | null, timeZone: string | null = 'America/Panama') =>
  storeTicketsEmail({ ...order(language), productName: PRODUCT, codes, eventAt, timeZone });
const voided = (language: Language, refund: NotificationRefund) =>
  storeTicketsVoidedEmail({ ...order(language), productName: PRODUCT, reason: REASON, refund, codes: ['ABCD2345'] });
const reopened = (language: Language) =>
  storeReopenedEmail({ language, buyerName: 'María Pérez', storeName: STORE, link: LINK, schoolName: SCHOOL });

/** 7 p.m. of December 20 in Panama. */
const EVENT = new Date('2026-12-21T00:00:00Z');
const all: Record<string, (language: Language) => RenderedEmail> = {
  grade,
  reminder,
  pickup,
  classroom: (l) => classroom(l, CHILD, GROUP),
  cancelled,
  tickets: (l) => tickets(l, ['ABCD2345'], EVENT),
  voided: (l) => voided(l, { kind: 'NONE' }),
  reopened,
};

describe('the school emails (LOC-001-S08) @FR-LOC-001.11 @BR-LOC-001.8', () => {
  it.each(Object.entries(all))('%s says its language on the page and keeps markup in typed text escaped', (_name, render) => {
    for (const language of ['es', 'en'] as const) {
      const { html } = render(language);
      expect(html).toContain(`<html lang="${language}"`);
      expect(html).not.toMatch(/<(A|7|b|José|todo|Navideña|Ñ)>/);
    }
  });

  it('grade, with and without a school', () => {
    const m = grade('en');
    expect(m.subject).toBe(`New grade for Lucía in ${COURSE}`);
    expect(preheader(m)).toBe('Examen «uno». Open it in Skooltrak to see the details.');
    expect(m.html).toContain('New grade</span>');
    expect(m.html).toContain('Matemáticas &lt;7&gt;');
    expect(lines(m)).toEqual([
      'Lucía has a new grade',
      'The teacher published a grade. You’ll find the details in Skooltrak.',
      `Student: ${STUDENT}`,
      `Course: ${COURSE}`,
      `Assessment: ${TITLE}`,
      `View grade: ${LINK}`,
      ...FOOTER,
      `You received this email because you’re a student or a family member at ${SCHOOL}.`,
      onBehalf,
    ]);
    expect(lines(grade('en', null)).slice(-2)).toEqual([
      'You received this email because you’re a student or a family member at this school.',
      'Skooltrak',
    ]);
  });

  it('reminder, dated on Panama’s day @BR-LOC-001.7', () => {
    const m = reminder('en');
    expect(m.subject).toBe(`Confirm that you read “${CHANNEL}”`);
    expect(preheader(m)).toBe('A post from November 25, 2026 is waiting for your confirmation.');
    expect(m.html).toMatch(/<strong[^>]*>“Avisos &lt;7°A&gt;”<\/strong>/);
    expect(lines(m)).toEqual([
      'You have a post to confirm',
      `Hi Íñigo, the channel “${CHANNEL}” has a post from November 25, 2026 that asks you to confirm you read it.`,
      `Open channel: ${LINK}`,
      ...FOOTER,
      'This is the only reminder you’ll get about this post.',
      'Skooltrak',
    ]);
    expect(reminder('es').text).toContain('25 de noviembre de 2026');
  });

  it('order ready for pickup, with and without a place and a store name', () => {
    const m = pickup('en');
    expect(m.subject).toBe('Your order T-0007 is ready');
    expect(preheader(m)).toBe('Pickup code: 4821.');
    expect(m.html).toContain('Order ready</span>');
    expect(lines(m)).toEqual([
      'Your order T-0007 is ready',
      `Hi María, your order from ${STORE} is ready to pick up. Show the pickup code at the store.`,
      'Order: T-0007',
      'Pickup code: 4821',
      `Pickup: ${PLACE}`,
      `View my order: ${LINK}`,
      ...FOOTER,
      placed,
      onBehalf,
    ]);
    expect(pickup('en', null).text).toContain('Pickup: At the store');
    const unnamed = pickup('en', null, null).text;
    expect(unnamed).toContain('your order from the store is ready');
    expect(unnamed).toContain('you placed an order at the store.');
    expect(unnamed).not.toContain('la tienda');
    expect(pickup('es', null, null).text).toContain('tu pedido en la tienda ya se puede retirar');
  });

  it('order going to the classroom, with and without a group', () => {
    const m = classroom('en', CHILD, GROUP);
    expect(m.subject).toBe(`Order T-0007 for ${CHILD} is going to their classroom`);
    expect(preheader(m)).toBe('We’ll deliver it to their classroom (7°A).');
    expect(lines(m)).toEqual([
      'Order T-0007 is going to their classroom',
      `Hi María, the order for ${CHILD} from ${STORE} is ready and going to their classroom (7°A). You don’t need to pick it up.`,
      'Order: T-0007',
      `For: ${CHILD}`,
      'Delivery: To their classroom · 7°A',
      `View my order: ${LINK}`,
      ...FOOTER,
      placed,
      onBehalf,
    ]);
    const bare = classroom('en', CHILD, null);
    expect(preheader(bare)).toBe('We’ll deliver it to their classroom.');
    expect(bare.text).toContain('is ready and going to their classroom. You don’t need');
    expect(bare.text).toContain('Delivery: To their classroom\n');
    const nobody = classroom('en', null, null, null);
    expect(nobody.subject).toBe('Order T-0007 for your child is going to their classroom');
    expect(nobody.text).toContain('the order for your child from the store is ready');
    expect(nobody.text).toContain('For: your child');
    expect(nobody.text).not.toMatch(/tu hijo|la tienda/);
    expect(classroom('es', null, null).subject).toBe('El pedido T-0007 de tu hijo va a su salón');
  });

  it('order cancelled', () => {
    const m = cancelled('en');
    expect(m.subject).toBe('Order T-0007 canceled');
    expect(preheader(m)).toBe('Reason: Se agotó &lt;todo&gt;');
    expect(m.html).toContain('Order canceled</span>');
    expect(lines(m)).toEqual([
      'We canceled your order T-0007',
      `Hi María, ${STORE} canceled your order. The items went back to the store’s stock.`,
      'Order: T-0007',
      `Reason: ${REASON}`,
      `View my order: ${LINK}`,
      ...FOOTER,
      placed,
      onBehalf,
    ]);
  });

  it('tickets, one code with an event and several without', () => {
    const one = tickets('en', ['ABCD2345'], EVENT);
    expect(one.subject).toBe(`Your tickets for ${PRODUCT}`);
    expect(preheader(one)).toBe('Your code: ABCD2345.');
    expect(one.html).toContain('Tickets ready</span>');
    expect(lines(one)).toEqual([
      `Your tickets for ${PRODUCT}`,
      `Hi María, these are the codes for your order T-0007 at ${STORE}. Show them at the event.`,
      'Order: T-0007',
      'Event: Sunday, December 20, 2026, 7:00\u00a0PM',
      'ABCD2345',
      `View my order: ${LINK}`,
      ...FOOTER,
      placed,
      onBehalf,
    ]);
    const several = tickets('en', ['ABCD2345', 'WXYZ6789'], null);
    expect(preheader(several)).toBe('Your codes: ABCD2345, WXYZ6789.');
    expect(several.text).not.toContain('Event:');
  });

  it('dates an event on the school’s clock, or Panama’s for a school with no zone @BR-LOC-001.7', () => {
    expect(tickets('es', ['A'], EVENT).text).toContain('Evento: domingo, 20 de diciembre de 2026, 7:00\u00a0p.\u00a0m.');
    expect(tickets('en', ['A'], EVENT, 'Europe/Madrid').text).toContain('Monday, December 21, 2026, 1:00\u00a0AM');
    expect(tickets('en', ['A'], EVENT, null).text).toContain('Sunday, December 20, 2026, 7:00\u00a0PM');
  });

  it.each<[NotificationRefund, string, string]>([
    [
      { kind: 'CREDIT', amount: 1250, currencyCode: 'USD' },
      '$1,250.00 stays as credit in the family account.',
      '$1,250.00 quedan como saldo a favor en la cuenta familiar.',
    ],
    [{ kind: 'CARD', amount: 10, currencyCode: 'USD' }, 'We’re refunding $10.00 to the card.', 'Devolvemos $10.00 a la tarjeta.'],
    [{ kind: 'CHARGE_REMOVED' }, 'We removed the charge from the family account.', 'Quitamos el cargo de la cuenta familiar.'],
    [{ kind: 'NONE' }, 'No charge was made.', 'No se hizo ningún cobro.'],
  ])('voided tickets, refund %o', (refund, english, spanish) => {
    const m = voided('en', refund);
    expect(m.subject).toBe('Tickets voided · Order T-0007');
    expect(preheader(m)).toBe('These codes are no longer valid. Reason: Se agotó &lt;todo&gt;');
    expect(m.html).toContain('Tickets voided</span>');
    expect(m.html).toContain('<s>ABCD2345</s>');
    expect(lines(m)).toEqual([
      `We voided your tickets for ${PRODUCT}`,
      `Hi María, ${STORE} canceled your order T-0007. These codes are no longer valid.`,
      'Order: T-0007',
      `Product: ${PRODUCT}`,
      `Reason: ${REASON}`,
      `Refund: ${english}`,
      'ABCD2345',
      `View my order: ${LINK}`,
      ...FOOTER,
      placed,
      onBehalf,
    ]);
    expect(voided('es', refund).text).toContain(`Reembolso: ${spanish}`);
  });

  it('store open again', () => {
    const m = reopened('en');
    expect(m.subject).toBe(`${STORE} is open again`);
    expect(preheader(m)).toBe('You can place your order now.');
    expect(m.html).toContain('Store open</span>');
    expect(lines(m)).toEqual([
      `${STORE} is open again`,
      `Hi María, ${STORE} is open again. You can place your order now.`,
      `Go to the store: ${LINK}`,
      ...FOOTER,
      `You received this email because you asked us to tell you when ${STORE} opened. This is the only notice: we won’t write to you about this again.`,
      onBehalf,
    ]);
  });
});
