import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import Auth from '../auth/auth';
import { LanguageService } from './language.service';

/** LOC-001: the shell's first paint is already in the user's language. */
export const languageGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const language = inject(LanguageService);
  await auth.waitUntilReady();
  await language.ready();
  return true;
};
