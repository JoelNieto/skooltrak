import { appBaseUrl } from '@/shared';
import type { Language } from '../language/language';
import { Copy, copyHtml, copyText, escapeHtml } from './html';

/** What a template fills in; the renderer owns the layout. All strings are escaped when rendered. */
export interface EmailContent {
  subject: string;
  /** Inbox preview line. */
  preheader: string;
  /** Small pill above the heading. */
  badge?: string;
  heading: Copy;
  paragraphs: Copy[];
  /** Label / value rows in a ruled box. */
  details?: [label: string, value: string][];
  /** Codes printed large in a box (ticket codes), under the details. */
  codes?: { code: string; voided?: boolean }[];
  /** Paragraphs after the details, before the button. */
  after?: Copy[];
  cta?: { label: string; url: string };
  /** Note box under the button (expiry, what to do if it lapses). */
  box?: Copy;
  /** Repeat the button's link as text, for clients that block buttons. */
  fallbackLink?: boolean;
  /** Shows "Enviado por Skooltrak en nombre de {school}" (or its English) in the footer. */
  school?: string | null;
  /** Why the recipient got this email. */
  reason: Copy;
  /** The language of the copy above; the layout's own sentences and `lang` follow it. Spanish if left out. */
  language?: Language;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const C = {
  paper: '#F4F6FB',
  white: '#FFFFFF',
  line: '#DCE2EF',
  night: '#0B1530',
  body: '#26314F',
  muted: '#475069',
  track: '#1B4FC3',
  orange: '#F58028',
};
const FONT_TEXT = "Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_HEAD = "'Space Grotesk', Geist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_MONO = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const p = (inner: string, cls = 'text', color = C.body, size = 16, lh = 26, mb = 16) =>
  `<p class="${cls}" style="margin:0 0 ${mb}px 0;font-family:${FONT_TEXT};font-size:${size}px;line-height:${lh}px;color:${color};">${inner}</p>`;

const LAYOUT: Record<Language, { fallback: string; onBehalfOf: (school: string) => string }> = {
  es: {
    fallback: '¿El botón no funciona? Copia este enlace en tu navegador:',
    onBehalfOf: (school) => `Enviado por Skooltrak en nombre de ${school}.`,
  },
  en: {
    fallback: 'Button not working? Copy this link into your browser:',
    onBehalfOf: (school) => `Sent by Skooltrak on behalf of ${school}.`,
  },
};

/** The email logos live with the web app's brand assets, served at `/brand` on this environment's origin. */
export function emailLogoBase(): string {
  return `${appBaseUrl()}/brand/email/`;
}

/** Renders one email: HTML (table layout, inline styles, dark mode), plain text, and the subject. */
export function renderEmail(e: EmailContent): RenderedEmail {
  const logoBase = emailLogoBase();
  const language = e.language ?? 'es';
  const layout = LAYOUT[language];
  const url = e.cta ? escapeHtml(e.cta.url) : '';
  const parts: string[] = [];

  if (e.badge) {
    parts.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;"><tr><td class="box" style="background:${C.paper};border-radius:999px;padding:6px 14px 6px 12px;font-family:${FONT_TEXT};font-size:14px;line-height:20px;font-weight:500;color:${C.night};"><span class="strong" style="color:${C.night};"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${C.orange};vertical-align:1px;margin-right:8px;"></span>${escapeHtml(e.badge)}</span></td></tr></table>`,
    );
  }
  parts.push(
    `<h1 class="h1" style="margin:0 0 16px 0;font-family:${FONT_HEAD};font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.01em;color:${C.night};">${copyHtml(e.heading)}</h1>`,
  );
  for (const t of e.paragraphs) parts.push(p(copyHtml(t)));
  if (e.details?.length) {
    const rows = e.details
      .map(([k, v], i) => {
        const rule = i ? `border-top:1px solid ${C.line};` : '';
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="muted rule" style="padding:12px 0;${rule}font-family:${FONT_TEXT};font-size:14px;line-height:20px;color:${C.muted};width:38%;vertical-align:top;">${escapeHtml(k)}</td><td class="strong rule" style="padding:12px 0;${rule}font-family:${FONT_TEXT};font-size:15px;line-height:20px;font-weight:500;color:${C.night};vertical-align:top;">${escapeHtml(v)}</td></tr></table>`;
      })
      .join('');
    parts.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="box" style="background:${C.paper};border-radius:12px;margin:8px 0 24px 0;"><tr><td style="padding:8px 20px;">${rows}</td></tr></table>`,
    );
  }
  if (e.codes?.length) {
    const rows = e.codes
      .map(
        (c) =>
          `<tr><td align="center" class="strong" style="padding:10px 0;font-family:${FONT_MONO};font-size:28px;line-height:34px;font-weight:700;letter-spacing:0.14em;color:${C.night};">${c.voided ? '<s>' : ''}${escapeHtml(c.code)}${c.voided ? '</s>' : ''}</td></tr>`,
      )
      .join('');
    parts.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="box" style="background:${C.paper};border-radius:12px;margin:8px 0 24px 0;">${rows}</table>`,
    );
  }
  for (const t of e.after ?? []) parts.push(p(copyHtml(t)));
  if (e.cta) {
    parts.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr><td class="btn" align="center" bgcolor="${C.track}" style="border-radius:999px;background:${C.track};"><a class="btn-a" href="${url}" style="display:inline-block;padding:14px 28px;font-family:${FONT_TEXT};font-size:16px;line-height:20px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px;">${escapeHtml(e.cta.label)}</a></td></tr></table>`,
    );
  }
  if (e.box) {
    parts.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="box" style="background:${C.paper};border-radius:12px;margin:0 0 24px 0;"><tr><td class="text" style="padding:16px 20px;font-family:${FONT_TEXT};font-size:14px;line-height:21px;color:${C.body};">${copyHtml(e.box)}</td></tr></table>`,
    );
  }
  if (e.cta && e.fallbackLink) {
    parts.push(
      p(layout.fallback, 'muted', C.muted, 13, 18, 4) +
        `<p class="text" style="margin:0;font-family:${FONT_MONO};font-size:12px;line-height:18px;color:${C.body};word-break:break-all;"><a class="link" href="${url}" style="color:${C.track};text-decoration:underline;">${url}</a></p>`,
    );
  }

  const footerLine = e.school ? layout.onBehalfOf(e.school) : 'Skooltrak';
  const footer = [p(copyHtml(e.reason), 'muted', C.muted, 12, 18, 8), p(escapeHtml(footerLine), 'muted', C.muted, 12, 18, 8)];

  const html = `<!DOCTYPE html>
<html lang="${language}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(e.subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono&family=Space+Grotesk:wght@700&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:0; -webkit-text-size-adjust:100%; }
  .logo-dark { display:none; }
  @media (max-width:600px) {
    .card { padding:28px 20px !important; }
    .h1 { font-size:22px !important; line-height:28px !important; }
    .gutter { padding-left:12px !important; padding-right:12px !important; }
  }
  @media (prefers-color-scheme: dark) {
    body, .page { background:#0B1530 !important; }
    .card { background:#131F42 !important; border-color:#24315A !important; }
    .h1, .strong { color:#F1F5FF !important; }
    .text { color:#D3DAEC !important; }
    .muted { color:#A7B0C8 !important; }
    .box { background:#1B2A55 !important; }
    .rule { border-color:#24315A !important; }
    .btn { background:#96C0FE !important; }
    .btn-a { color:#0B1530 !important; }
    .link { color:#96C0FE !important; }
    .logo-light { display:none !important; }
    .logo-dark { display:block !important; }
  }
</style>
</head>
<body class="page" style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(e.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="page" style="background:${C.paper};">
<tr><td align="center" class="gutter" style="padding:32px 16px 40px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td style="padding:0 4px 20px 4px;">
      <img class="logo-light" src="${escapeHtml(logoBase)}logo-color@2x.png" width="148" height="31" alt="Skooltrak" style="display:block;border:0;width:148px;height:auto;">
      <img class="logo-dark" src="${escapeHtml(logoBase)}logo-on-dark@2x.png" width="148" height="31" alt="Skooltrak" style="border:0;width:148px;height:auto;">
    </td></tr>
    <tr><td class="card" style="background:${C.white};border:1px solid ${C.line};border-radius:16px;padding:40px;">
      ${parts.join('\n      ')}
    </td></tr>
    <tr><td style="padding:24px 4px 0 4px;">
      ${footer.join('\n      ')}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const lines: string[] = [copyText(e.heading), ''];
  for (const t of e.paragraphs) lines.push(copyText(t), '');
  if (e.details?.length) {
    for (const [k, v] of e.details) lines.push(`${k}: ${v}`);
    lines.push('');
  }
  if (e.codes?.length) {
    for (const c of e.codes) lines.push(c.code);
    lines.push('');
  }
  for (const t of e.after ?? []) lines.push(copyText(t), '');
  if (e.cta) lines.push(`${e.cta.label}: ${e.cta.url}`, '');
  if (e.box) lines.push(copyText(e.box), '');
  lines.push('—', copyText(e.reason), footerLine);

  return { subject: e.subject, html, text: lines.join('\n') };
}
