import { existsSync, readFileSync } from 'fs';
import { E2E_EMAIL_FILE } from '../../scripts/e2e-env';

/** The emails sent to an address, oldest first. The file outlives a run: count before asking for a new one. */
export function emailsTo(address: string): { subject: string; html: string }[] {
  if (!existsSync(E2E_EMAIL_FILE)) return [];
  return readFileSync(E2E_EMAIL_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { to: string; subject: string; html: string })
    .filter((m) => m.to === address);
}

/** The links to `page` (`/reset-password`, `/register`) emailed to an address, oldest first, as path + query. */
export function emailedLinks(address: string, page: string): string[] {
  const link = new RegExp(`https?://[^"'<\\s]+${page}\\?token=[^"'<\\s]+`);
  return emailsTo(address)
    .flatMap((m) => m.html.match(link)?.[0] ?? [])
    .map((found) => new URL(found.replace(/&amp;/g, '&')))
    .map((url) => `${url.pathname}${url.search}`);
}
