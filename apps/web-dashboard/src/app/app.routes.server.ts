import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  // Protected routes (with authGuard) - must use Client mode
  // because they depend on localStorage which is only available in browser
  // Public routes can use Server mode for better SEO, but Client is fine too
  {
    path: 'login',
    renderMode: RenderMode.Server,
    // LOC-001-S05: the page's language depends on these two headers, so no one else may reuse the answer.
    headers: { Vary: 'Accept-Language, Cookie', 'Cache-Control': 'private, no-store' },
  },
  {
    path: '',
    renderMode: RenderMode.Client,
  },
  {
    path: '**',
    renderMode: RenderMode.Client,
  },
];
