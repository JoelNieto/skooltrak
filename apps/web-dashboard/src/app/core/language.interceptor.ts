import { HttpInterceptorFn } from '@angular/common/http';
import { inject, untracked } from '@angular/core';
import { I18n } from './i18n/i18n';

/** BR-LOC-001.11: our API answers in the language on screen. Other addresses, such as storage, get no header. */
export const languageInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const i18n = inject(I18n);
  // Untracked: a request started inside an effect must not be sent again when the language changes.
  return next(req.clone({ setHeaders: { 'Accept-Language': untracked(i18n.language) } }));
};
