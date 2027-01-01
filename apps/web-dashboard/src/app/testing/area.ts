import type { AreaT } from '../core/i18n/i18n';

/** An area's `t` over one of its dictionaries, for specs of plain functions. */
export function textsOf<T extends object>(texts: T): AreaT<T> {
  return (key, params) =>
    String(key)
      .split('.')
      .reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], texts)
      ?.toString()
      .replace(/\{\{ (\w+) \}\}/g, (_, name: string) => String(params?.[name])) ?? '';
}
