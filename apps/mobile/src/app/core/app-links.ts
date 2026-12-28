import { ORG_PARAM } from '@/shared';

/** A link the app can open itself (MOB-004): the in-app route and the organization it names. */
export interface ResolvedLink {
  route: string[];
  organizationId: string | null;
  /** Query parameters for the in-app route, e.g. the course detail's tab. */
  queryParams?: Record<string, string>;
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
  // MOB-003-S05: a child's grades or attendance in one course (grade and attendance notifications).
  if (url.pathname === '/parent/progress') {
    const student = url.searchParams.get('student');
    const course = url.searchParams.get('course');
    const tab = url.searchParams.get('tab');
    if (!student || !course) return null;
    return {
      route: ['/courses', student, course],
      organizationId: url.searchParams.get(ORG_PARAM),
      ...(tab ? { queryParams: { tab } } : {}),
    };
  }
  // MOB-003-S09: one child's Tareas (Inicio's overdue-work alerts).
  if (url.pathname === '/tareas') {
    const child = url.searchParams.get('child');
    return { route: ['/tareas'], organizationId: null, ...(child ? { queryParams: { child } } : {}) };
  }
  // STO-001-S11: a school's store and one of its orders. `/store/manage…` is the back office, not a store.
  const store = /^\/store\/(?!manage(?:\/|$))([^/]+)(?:\/orders\/([^/]+))?$/.exec(url.pathname);
  if (store) {
    const [, slug, orderId] = store;
    return {
      route: ['/store', decodeURIComponent(slug), ...(orderId ? ['orders', decodeURIComponent(orderId)] : [])],
      organizationId: url.searchParams.get(ORG_PARAM),
    };
  }
  for (const { pattern, route } of ROUTES) {
    const match = pattern.exec(url.pathname);
    if (match) {
      return { route: route(decodeURIComponent(match[1])), organizationId: url.searchParams.get(ORG_PARAM) };
    }
  }
  return null;
}
