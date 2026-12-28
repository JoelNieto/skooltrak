import { DestroyRef, inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn } from '@angular/router';
import { LanguageService } from './language.service';
import { SignedOutLanguage } from './signed-out-language';

/**
 * For a page that learns the inviting organization's language from the API. Call it in the constructor or
 * a field initializer, then await the returned function before showing the content. The language is
 * forgotten when the component is destroyed.
 */
export function injectInvitationLanguage(): (language: unknown) => Promise<void> {
  const signedOut = inject(SignedOutLanguage);
  const languages = inject(LanguageService);
  let left = false;
  inject(DestroyRef).onDestroy(() => {
    left = true;
    signedOut.clearInvitation();
  });
  return async (language) => {
    if (left) return;
    signedOut.showInvitation(language);
    await languages.ready();
  };
}

/** For links that carry `?lang=`: the page first paints in that language. An unknown value is ignored. */
export const invitationLinkLanguage: CanActivateFn = async (route) => {
  const signedOut = inject(SignedOutLanguage);
  const languages = inject(LanguageService);
  signedOut.showInvitation(route.queryParamMap.get('lang'));
  await languages.ready();
  return true;
};

export const forgetInvitationLanguage: CanDeactivateFn<unknown> = () => {
  inject(SignedOutLanguage).clearInvitation();
  return true;
};
