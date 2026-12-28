import { Resource } from '@angular/core';

/**
 * `value()` throws on a failed request, which can leave the page undrawn: this gives `undefined`
 * instead, so whoever reads it carries on and can show its own error state.
 */
export function loaded<T>(resource: Resource<T>): T | undefined {
  return resource.hasValue() ? resource.value() : undefined;
}
