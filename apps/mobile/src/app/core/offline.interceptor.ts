import { HttpErrorResponse, HttpInterceptorFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, of, tap, throwError } from 'rxjs';
import { Connectivity } from './connectivity';
import { OfflineCache } from './offline-cache';

/**
 * MOB-003-S06 (FR-MOB-003.11): the reads a guardian can look at again without a connection. Inicio,
 * Cursos and a course, Horario, the Mensajes lists, a conversation or channel, Notificaciones, the
 * schools list the app needs to open and, since STO-001-S11 (FRD STO-001 §8), the store: the store
 * list, a store, its categories and products, and the guardian's own orders, so a loaded pickup code
 * can be shown without signal. Nothing else is kept, and payment data (cards, the family account)
 * never is (BR-MOB-003.4).
 */
const READABLE_OFFLINE: RegExp[] = [
  /^\/api\/v1\/me\/organizations$/,
  /^\/api\/v1\/home\/parent\/children$/,
  /^\/api\/v1\/home\/parent\/child\/[^/]+$/,
  /^\/api\/v1\/home\/parent\/child\/[^/]+\/courses(\/[^/]+)?$/,
  /^\/api\/v1\/home\/parent\/child\/[^/]+\/assignments\/[^/]+$/,
  /^\/api\/v1\/home\/parent\/child\/[^/]+\/work$/,
  /^\/api\/v1\/groups-schedules\/mine$/,
  /^\/api\/v1\/communication\/(channels|direct|unread)$/,
  /^\/api\/v1\/communication\/channels\/[^/]+$/,
  /^\/api\/v1\/communication\/direct\/(?!teachers$)(?!schools$)[^/]+$/,
  /^\/api\/v1\/notifications$/,
  /^\/api\/v1\/store\/public\/(schools|categories|products)$/,
  /^\/api\/v1\/store\/public\/schools\/by-slug\/[^/]+$/,
  /^\/api\/v1\/store\/public\/products\/[^/]+$/,
  /^\/api\/v1\/store\/orders(\/[^/]+)?$/,
];

/** BR-MOB-003.4, decided 2026-12-03: the newest 50 messages or posts of a conversation or channel. */
export const OFFLINE_THREAD_LIMIT = 50;

/** The schools list: the app needs it to open, before a school is chosen. */
const PER_USER = /^\/api\/v1\/me\/organizations$/;

export function readableOffline(url: string): boolean {
  return READABLE_OFFLINE.some((p) => p.test(url));
}

/** The request as a cache key: path and its query, sorted. */
export function offlineKey(req: HttpRequest<unknown>): string {
  const params = req.params
    .keys()
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(req.params.get(k) ?? '')}`)
    .join('&');
  return params ? `${req.url}?${params}` : req.url;
}

/** Keeps only the newest `limit` items (by `createdAt`), in their order. */
export function keepNewest<T extends { createdAt: string }>(items: T[], limit = OFFLINE_THREAD_LIMIT): T[] {
  if (items.length <= limit) return items;
  const cut = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[limit - 1].createdAt;
  const kept = items.filter((i) => i.createdAt >= cut);
  return kept.length > limit ? kept.slice(kept.length - limit) : kept;
}

function trimmed(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const value = body as Record<string, unknown>;
  for (const field of ['messages', 'posts']) {
    if (Array.isArray(value[field])) {
      return { ...value, [field]: keepNewest(value[field] as { createdAt: string }[]) };
    }
  }
  return body;
}

export const offlineInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const connectivity = inject(Connectivity);
  const cache = inject(OfflineCache);
  const cacheable = req.method === 'GET' && readableOffline(req.url);
  const key = cacheable ? offlineKey(req) : '';
  const perUser = PER_USER.test(req.url);

  return next(req).pipe(
    tap((event) => {
      if (event instanceof HttpResponse) {
        connectivity.markOnline();
        if (cacheable && event.ok) cache.save(key, trimmed(event.body), undefined, perUser);
      }
    }),
    catchError((error: unknown) => {
      // Status 0: no answer at all (no connection, or the API can't be reached).
      if (error instanceof HttpErrorResponse && error.status === 0) {
        connectivity.markOffline();
        const saved = cacheable ? cache.read(key, undefined, perUser) : null;
        if (saved) {
          connectivity.servedFromCache(saved.savedAt);
          return of(new HttpResponse({ status: 200, url: req.url, body: saved.body }));
        }
      }
      return throwError(() => error);
    }),
  );
};
