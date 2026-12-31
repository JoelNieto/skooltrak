import { DestroyRef, inject, Signal, signal } from '@angular/core';

/** A `matchMedia` query as a signal. Call it in an injection context. */
export function mediaQuery(query: string): Signal<boolean> {
  const mq = typeof window !== 'undefined' ? window.matchMedia?.(query) : undefined;
  const matches = signal(mq?.matches ?? false);
  if (mq) {
    const onChange = (e: MediaQueryListEvent) => matches.set(e.matches);
    mq.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
  }
  return matches.asReadonly();
}
