import { afterEach, describe, expect, it, vi } from 'vitest';

// The real `appBaseUrl` reads the same variables; the @/shared barrel pulls in Angular code.
vi.mock('@/shared', () => ({
  appBaseUrl: () => (process.env['DASHBOARD_URL'] || process.env['APP_URL'] || 'http://localhost:4200').replace(/\/+$/, ''),
}));

import { bold, escapeHtml, h } from './html';
import { renderEmail } from './render-email';
import {
  accountDeletedEmail,
  accountDeletionRequestedEmail,
  gradePublishedEmail,
  storeOrderCancelledEmail,
  storeOrderReadyEmail,
  storeTicketsEmail,
  storeTicketsVoidedEmail,
  storeReopenedEmail,
  magicLinkEmail,
  memberInvitationEmail,
  resetPasswordEmail,
  welcomeEmail,
} from './templates';

const LINK = 'https://app.skooltrak.com/reset-password?token=abc&email=maria%40ejemplo.com';
const base = {
  subject: 'Asunto',
  preheader: 'Vista previa',
  heading: 'Titulo',
  paragraphs: ['Parrafo'],
  cta: { label: 'Abrir', url: LINK },
  reason: 'Motivo',
  language: 'es' as const,
};

describe('renderEmail', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('is Spanish, with a hidden preheader and the subject as title', () => {
    const { html, subject } = renderEmail(base);
    expect(subject).toBe('Asunto');
    expect(html).toContain('<html lang="es"');
    expect(html).toMatch(/display:none[^>]*>Vista previa/);
    expect(html).toContain('<title>Asunto</title>');
  });

  it("says its own sentences and `lang` in the copy's language", () => {
    const english = renderEmail({ ...base, language: 'en', fallbackLink: true, school: 'Colegio San Andrés' });
    expect(english.html).toContain('<html lang="en"');
    expect(english.html).toContain('Button not working? Copy this link into your browser:');
    expect(english.html).toContain('Sent by Skooltrak on behalf of Colegio San Andrés.');
    expect(english.text).toContain('Sent by Skooltrak on behalf of Colegio San Andrés.');
    expect(english.html).not.toContain('no funciona');
    expect(english.html).not.toContain('Enviado por');
  });

  it('escapes every interpolated value, names and organization names included', () => {
    const evil = '<a href=x>Colegio</a> & "Co"';
    const { html, text } = renderEmail({
      ...base,
      subject: evil,
      preheader: evil,
      heading: `Hola ${evil}`,
      paragraphs: [evil, h`Con ${bold(evil)} y ${evil}`],
      details: [[evil, evil]],
      box: h`Caja ${evil}`,
      reason: evil,
      school: evil,
      cta: { label: evil, url: 'https://x.test/?a="1"&b=<2>' },
      fallbackLink: true,
    });
    expect(html).not.toContain('<a href=x>');
    expect(html).toContain('&lt;a href=x&gt;Colegio&lt;/a&gt; &amp; &quot;Co&quot;');
    expect(html).toContain('href="https://x.test/?a=&quot;1&quot;&amp;b=&lt;2&gt;"');
    // The text part is not HTML: values stay as they were typed.
    expect(text).toContain(evil);
  });

  it('produces a plain-text part with the link', () => {
    const { text } = renderEmail({ ...base, box: h`Vence en <strong>1 hora</strong>.`, school: 'Colegio San Andrés' });
    expect(text).toContain('Titulo');
    expect(text).toContain(`Abrir: ${LINK}`);
    expect(text).toContain('Vence en 1 hora.');
    expect(text).not.toMatch(/<[a-z]/);
    expect(text).toContain('Enviado por Skooltrak en nombre de Colegio San Andrés.');
  });

  it('builds the logo URL from DASHBOARD_URL, then APP_URL, so staging stays on staging', () => {
    process.env['DASHBOARD_URL'] = 'https://staging.skooltrak.test/';
    process.env['APP_URL'] = 'https://other.test';
    expect(renderEmail(base).html).toContain('src="https://staging.skooltrak.test/brand/email/logo-color@2x.png"');
    expect(renderEmail(base).html).toContain('src="https://staging.skooltrak.test/brand/email/logo-on-dark@2x.png"');
    delete process.env['DASHBOARD_URL'];
    expect(renderEmail(base).html).toContain('src="https://other.test/brand/email/logo-color@2x.png"');
  });

  it('puts the link in the button and, when asked, in a copyable fallback; never in a logo href', () => {
    const { html } = renderEmail({ ...base, fallbackLink: true });
    const href = escapeHtml(LINK);
    expect(html.match(new RegExp(`href="${href.replace(/[?]/g, '\\?')}"`, 'g'))).toHaveLength(2);
    expect(html.match(/href="/g)).toHaveLength(3); // fonts stylesheet + button + fallback
    expect(renderEmail(base).html).not.toContain('no funciona');
  });

  it('shows the school footer only when a school is given', () => {
    expect(renderEmail({ ...base, school: 'Colegio San Andrés' }).html).toContain('Enviado por Skooltrak en nombre de Colegio San Andrés.');
    expect(renderEmail(base).html).not.toContain('en nombre de');
  });

  it('omits the button and its fallback when there is no cta', () => {
    const { html, text } = renderEmail({ ...base, cta: undefined, fallbackLink: true });
    expect(html).not.toContain('class="btn-a"');
    expect(text).not.toContain(LINK);
  });
});

describe('templates', () => {
  it('welcome names the school, role and the 24 h lifetime, and escapes the school', () => {
    const m = welcomeEmail({ name: 'María Fernanda', role: 'teacher', organizationName: '<i>San</i> Andrés', link: LINK });
    expect(m.subject).toBe('Configura tu cuenta en <i>San</i> Andrés');
    expect(m.html).toContain('Hola María, ya tienes cuenta en &lt;i&gt;San&lt;/i&gt; Andrés');
    expect(m.html).toContain('cuenta de docente');
    expect(m.html).toContain('<strong>24 horas</strong>');
    expect(m.html).toContain('en nombre de &lt;i&gt;San&lt;/i&gt; Andrés');
  });

  it('reset password says 1 hour and works without a name', () => {
    const m = resetPasswordEmail({ name: '', link: LINK });
    expect(m.html).toContain('<strong>1 hora</strong>');
    expect(m.text).toContain('Recibimos una solicitud');
  });

  it('magic link states the ttl and has no fallback link', () => {
    const m = magicLinkEmail({ name: 'Ana Torres', link: LINK });
    expect(m.html).toContain('<strong>15 minutos</strong>');
    expect(m.html).not.toContain('no funciona');
    expect(magicLinkEmail({ name: 'Ana', link: LINK, ttlMs: 30 * 60_000 }).html).toContain('30 minutos');
  });

  it('member invitation uses the invitation expiry, else 48 hours', () => {
    const input = { inviterName: 'Ana <b>', organizationName: 'Colegio', link: LINK };
    expect(memberInvitationEmail(input).html).toContain('<strong>48 horas</strong>');
    const dated = memberInvitationEmail({ ...input, expiresAt: new Date('2026-12-17T12:00:00Z') });
    expect(dated.html).toContain('diciembre');
    expect(dated.html).not.toContain('48 horas');
    expect(dated.html).toContain('Ana &lt;b&gt; te invitó');
  });

  it('grade email has the button and the school footer, and keeps the score out', () => {
    const m = gradePublishedEmail({
      language: 'es',
      studentName: 'Lucía Herrera Pinzón',
      courseName: 'Matemáticas',
      gradeTitle: 'Prueba',
      link: LINK,
      schoolName: 'Colegio San Andrés',
    });
    expect(m.subject).toBe('Nueva calificación de Lucía en Matemáticas');
    expect(m.html).toContain('Ver calificación');
    expect(m.html).toContain('en nombre de Colegio San Andrés');
  });

  it('account deletion: the request names the date and has no button; the final email has none either', () => {
    const m = accountDeletionRequestedEmail({ firstName: 'María', dueAt: new Date('2027-01-08T15:00:00Z'), deletedUserName: 'Usuario eliminado' });
    expect(m.subject).toBe('Tu cuenta de Skooltrak se eliminará el 8 de enero de 2027');
    expect(m.html).toContain('«Conservar mi cuenta»');
    expect(m.html).not.toContain('class="btn-a"');
    expect(accountDeletedEmail({ firstName: 'María' }).html).not.toContain('class="btn-a"');
  });

  it('store order emails carry the number, the pickup code or the reason, and escape names', () => {
    const ready = storeOrderReadyEmail({
      language: 'es',
      buyerName: 'Ana <b>',
      orderNumber: 'T-0007',
      storeName: 'Tienda Colegio',
      pickup: 'Biblioteca · 7:30 a 9:00',
      pickupCode: '4821',
      link: LINK,
      schoolName: 'Colegio San Andrés',
    });
    expect(ready.subject).toBe('Tu pedido T-0007 está listo');
    expect(ready.html).toContain('4821');
    expect(ready.html).toContain('Biblioteca');
    expect(ready.html).toContain('Ver mi pedido');
    expect(ready.html).not.toContain('<b>');

    const cancelled = storeOrderCancelledEmail({
      language: 'es',
      buyerName: 'Ana',
      orderNumber: 'T-0007',
      storeName: 'Tienda Colegio',
      reason: 'Talla equivocada',
      link: LINK,
    });
    expect(cancelled.subject).toBe('Pedido T-0007 cancelado');
    expect(cancelled.html).toContain('Talla equivocada');
  });

  it('store order ready email, classroom variant: names the child and group, no pickup code', () => {
    const ready = storeOrderReadyEmail({
      language: 'es',
      buyerName: 'Paula',
      orderNumber: 'T-0012',
      storeName: 'Tienda Colegio',
      pickup: null,
      pickupCode: '4821',
      classroom: { child: 'Ana <b>', group: '7°A E2E' },
      link: LINK,
    });
    expect(ready.subject).toBe('El pedido T-0012 de Ana <b> va a su salón');
    expect(ready.html).toContain('7°A E2E');
    expect(ready.html).toContain('Ver mi pedido');
    expect(ready.html).not.toContain('4821');
    expect(ready.html).not.toContain('Código de retiro');
    expect(ready.html).not.toContain('<b>');
  });

  it('store reopened email names the store, escapes names and links to it', () => {
    const m = storeReopenedEmail({ language: 'es', buyerName: 'Ana <b>', storeName: 'Tienda Colegio', link: LINK, schoolName: 'Colegio' });
    expect(m.subject).toBe('La tienda Tienda Colegio ya abrió');
    expect(m.html).toContain('Ir a la tienda');
    expect(m.html).not.toContain('<b>');
  });

  it('ticket emails print the codes large, escape names, and strike voided codes', () => {
    const codes = storeTicketsEmail({
      language: 'es',
      buyerName: 'Paula <b>',
      orderNumber: 'T-0021',
      storeName: 'Tienda Colegio',
      productName: 'Entrada E2E',
      eventAt: new Date('2025-12-21T00:00:00Z'),
      timeZone: 'America/Panama',
      codes: ['ABCD2345', 'WXYZ6789'],
      link: LINK,
    });
    expect(codes.subject).toBe('Tus entradas de Entrada E2E');
    expect(codes.html).toContain('ABCD2345');
    expect(codes.html).toContain('font-size:28px');
    expect(codes.html).not.toContain('<s>');
    expect(codes.html).not.toContain('<b>');
    expect(codes.text).toContain('WXYZ6789');
    expect(codes.text).toContain('sábado, 20 de diciembre');

    const voided = storeTicketsVoidedEmail({
      language: 'es',
      buyerName: 'Paula',
      orderNumber: 'T-0021',
      storeName: 'Tienda Colegio',
      productName: 'Entrada E2E',
      reason: 'La familia no asistirá',
      refund: { kind: 'CARD', amount: 10, currencyCode: 'USD' },
      codes: ['ABCD2345'],
      link: LINK,
    });
    expect(voided.subject).toBe('Entradas anuladas · Pedido T-0021');
    expect(voided.html).toContain('<s>ABCD2345</s>');
    expect(voided.html).toContain('Devolvemos $10.00 a la tarjeta.');
    expect(voided.text).toContain('Estos códigos ya no son válidos.');
  });
});
