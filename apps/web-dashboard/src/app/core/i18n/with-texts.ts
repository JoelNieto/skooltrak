import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { I18n, TextArea } from './i18n';

/**
 * Route entry that downloads the screen's texts, in the language on screen, before it opens:
 * `...withTexts(() => import('./parent/i18n/family.texts').then((m) => m.FAMILY_TEXTS))`. The definitions are
 * imported dynamically, so they stay out of the first page. It never stops a navigation.
 */
export function withTexts(...areas: (() => Promise<TextArea>)[]): { resolve: { texts: ResolveFn<true> } } {
  const texts: ResolveFn<true> = () => {
    const i18n = inject(I18n);
    return Promise.all(areas.map((area) => area().then((definition) => i18n.loadArea(definition)))).then(
      () => true as const,
      () => true as const,
    );
  };
  return { resolve: { texts } };
}
