import { linkedSignal, Resource, Signal } from '@angular/core';
import { isRefusal } from './action-error';

/**
 * LOC-001-S12: what a polled resource last loaded for `key`, kept while it is asked again or a poll fails (a
 * failed resource holds no value). `undefined` until the first load for that key, and once the API refuses it.
 * The resource must have no `defaultValue`, or a retry would read as a load.
 */
export function lastLoaded<T>(key: () => string, source: Resource<T | undefined>): Signal<T | undefined> {
  return linkedSignal<{ key: string; loaded: T | undefined; refused: boolean }, T | undefined>({
    source: () => ({
      key: key(),
      loaded: source.hasValue() ? source.value() : undefined,
      refused: isRefusal(source.error()),
    }),
    computation: ({ key, loaded, refused }, previous) =>
      loaded ?? (!refused && previous?.source.key === key ? previous.value : undefined),
  });
}
