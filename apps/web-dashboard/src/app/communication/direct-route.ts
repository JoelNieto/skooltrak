import { UrlMatcher } from '@angular/router';

/**
 * COM-006 FR .5: `/communication/direct` and `/communication/direct/:id` are one route. Two route
 * entries would make Angular build the page again when a row is chosen from the bare list, and the
 * list would reload and blank. With one route the `Direct` page stays, and its `id` input (bound from
 * the route's params) just changes. A matcher keeps `id` on the page's own route, which child routes
 * could not do (a parent's component doesn't see its children's params).
 */
export const directMatcher: UrlMatcher = (segments) => {
  if (segments[0]?.path !== 'communication' || segments[1]?.path !== 'direct') return null;
  if (segments.length === 2) return { consumed: segments };
  if (segments.length === 3) return { consumed: segments, posParams: { id: segments[2] } };
  return null;
};
