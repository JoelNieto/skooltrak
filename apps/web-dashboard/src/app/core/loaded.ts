import { linkedSignal, Resource, Signal } from '@angular/core';

/**
 * `value()` throws on a failed request, which can leave the page undrawn: this gives `undefined`
 * instead, so whoever reads it carries on and can show its own error state.
 */
export function loaded<T>(resource: Resource<T>): T | undefined {
  return resource.hasValue() ? resource.value() : undefined;
}

/**
 * As `loaded`, but the value stays while the same thing (`subject`) is asked for again, as after a language
 * switch, so the screen isn't blanked meanwhile. Another subject starts empty.
 */
export function keptValue<T>(resource: Resource<T>, subject: () => unknown): Signal<T | undefined> {
  return linkedSignal<{ subject: unknown; value: T | undefined; loading: boolean }, T | undefined>({
    source: () => ({ subject: subject(), value: loaded(resource), loading: resource.isLoading() }),
    computation: ({ subject, value, loading }, previous) =>
      value ?? (loading && previous !== undefined && previous.source.subject === subject ? previous.value : undefined),
  });
}
