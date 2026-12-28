import { existsSync, readFileSync } from 'fs';
import { E2E_EMAIL_FILE } from '../../scripts/e2e-env';

/** The links to `page` (`/reset-password`, `/register`) emailed to an address, oldest first, as path + query. */
export function emailedLinks(address: string, page: string): string[] {
  if (!existsSync(E2E_EMAIL_FILE)) return [];
  const link = new RegExp(`https?://[^"'<\\s]+${page}\\?token=[^"'<\\s]+`);
  return readFileSync(E2E_EMAIL_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { to: string; html: string })
    .filter((m) => m.to === address)
    .flatMap((m) => m.html.match(link)?.[0] ?? [])
    .map((found) => new URL(found.replace(/&amp;/g, '&')))
    .map((url) => `${url.pathname}${url.search}`);
}
