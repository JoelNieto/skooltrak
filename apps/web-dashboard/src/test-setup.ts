import '@angular/compiler';
import { setupTestBed } from '@analogjs/vitest-angular/setup-testbed';

// The apps run zoneless (provideZonelessChangeDetection) and zone.js is not installed.
setupTestBed({ zoneless: true });

// jsdom does not implement matchMedia; ThemeService and media-query code expect it.
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  });
}

// The root Auth service calls authClient.getSession() on construction, which would hit the
// network and reject after a spec finished (EnvironmentTeardownError in CI). Answer the
// session lookup locally with "no session"; every other request goes through untouched.
const realFetch = globalThis.fetch?.bind(globalThis);
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (url.includes('/api/auth/get-session')) {
    return Promise.resolve(
      new Response('null', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }
  return realFetch(input, init);
}) as typeof fetch;
