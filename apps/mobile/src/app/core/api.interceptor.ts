import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { SessionToken } from './session-token';

/**
 * Every `/api/...` request goes to this build's API (BR-MOB-001.5) with the session as a bearer
 * token (BR-MOB-001.2). Cookies are never sent or stored (`credentials: 'omit'`): the phone has no
 * cookie jar to rely on, and the token in secure storage is the only credential.
 *
 * A 401 on a request that carried a token means the session ended or expired on the server; the
 * session service then signs out locally and shows the sign-in screen.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) {
    return next(req);
  }
  const sessionToken = inject(SessionToken);
  const token = sessionToken.value();

  const request = req.clone({
    url: `${environment.apiBaseUrl}${req.url}`,
    credentials: 'omit',
    withCredentials: false,
    // BR-LOC-001.11: the app is in Spanish until LOC-001-S23, so its errors must be too.
    setHeaders: { 'Accept-Language': 'es', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });

  return next(request).pipe(
    catchError((error: unknown) => {
      if (token && error instanceof HttpErrorResponse && error.status === 401) {
        sessionToken.rejected.next();
      }
      return throwError(() => error);
    }),
  );
};
