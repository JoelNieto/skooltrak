import { ORG_PARAM } from '@/shared';

/** A link the app can open itself (MOB-004): the in-app route and the organization it names. */
export interface ResolvedLink {
  route: string[];
  organizationId: string | null;
}

/**
 * Web links (from `buildAppLink`, absolute or relative) → in-app routes. Only destinations with an
 * in-app screen resolve; anything else returns null and opens on the web. MOB-004-S02 extends this
 * to the rest of BR-MOB-004.2 as their screens arrive.
 */
const ROUTES: { pattern: RegExp; route: (id: string) => string[] }[] = [
  { pattern: /^\/communication\/direct\/([^/]+)$/, route: (id) => ['/messages/direct', id] },
  // A guardian's school-inbox conversation is a direct conversation on their side (COM-004).
  { pattern: /^\/communication\/inbox\/([^/]+)$/, route: (id) => ['/messages/direct', id] },
  { pattern: /^\/communication\/channels\/([^/]+)$/, route: (id) => ['/messages/channels', id] },
];

export function resolveAppLink(link: string): ResolvedLink | null {
  let url: URL;
  try {
    url = new URL(link, 'http://app.local');
  } catch {
    return null;
  }
  for (const { pattern, route } of ROUTES) {
    const match = pattern.exec(url.pathname);
    if (match) {
      return { route: route(decodeURIComponent(match[1])), organizationId: url.searchParams.get(ORG_PARAM) };
    }
  }
  return null;
}
