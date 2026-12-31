import { DestroyRef, effect, inject, Service, Signal, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, PRIMARY_OUTLET, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18n, TranslationKey } from './i18n/i18n';

/** Route `data` for a tab title that follows the language: `data: translatedTitle('login.title')`. */
export function translatedTitle(key: TranslationKey): { titleKey: TranslationKey } {
  return { titleKey: key };
}

/**
 * LOC-001-S05: a route with `data.titleKey` is titled `<translated text> | Skooltrak` and re-titled when the
 * language changes. A route with a plain `title` keeps it, as with Angular's default strategy.
 * A screen that names what it shows (a receipt's number) writes that over its route's title with `titleScreen`.
 */
@Service()
export class TranslatedTitleStrategy extends TitleStrategy {
  readonly #title = inject(Title);
  readonly #i18n = inject(I18n);
  readonly #key = signal<TranslationKey | null>(null);

  /** The title of the screen on display, when it names itself. */
  readonly #screen = signal<Signal<string | null> | null>(null);

  constructor() {
    super();
    effect(() => this.#write(this.#key()));
  }

  /**
   * Titles the tab `<text> | Skooltrak` while the calling screen lives; `null` leaves the route's title. Call in
   * the screen's injection context.
   */
  titleScreen(text: Signal<string | null>): void {
    this.#screen.set(text);
    inject(DestroyRef).onDestroy(() => {
      if (this.#screen() === text) this.#screen.set(null);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    let route: ActivatedRouteSnapshot | undefined = snapshot.root;
    let leaf = route;
    while (route) {
      leaf = route;
      route = route.children.find((child) => child.outlet === PRIMARY_OUTLET);
    }
    const key = (leaf.routeConfig?.data?.['titleKey'] as TranslationKey | undefined) ?? null;
    this.#key.set(key);
    if (key) return this.#write(key);
    const title = this.buildTitle(snapshot);
    if (title !== undefined) this.#title.setTitle(title);
  }

  #write(key: TranslationKey | null): void {
    const text = this.#screen()?.() ?? (key && this.#i18n.t(key));
    if (text) this.#title.setTitle(`${text} | Skooltrak`);
  }
}
