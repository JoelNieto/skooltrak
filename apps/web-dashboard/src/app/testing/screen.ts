/** Helpers for specs that render a screen and read it as a person (or a screen reader) would. */

/** The visible text and the accessible texts (labels, placeholders, titles) of a rendered screen, in one line. */
export function screenText(root: Element): string {
  const attributes = ['aria-label', 'placeholder', 'title', 'alt'];
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '');
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    for (const name of attributes) parts.push(element.getAttribute(name) ?? '');
    element.childNodes.forEach(walk);
  };
  walk(root);
  return parts
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' | ');
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The Spanish texts of a dictionary (nested objects, or a list) that can be read in `screen`: none should be
 * when it is rendered in English. A `{{ value }}` matches anything, and a text only counts as whole words.
 */
export function spanishLeft(screen: string, spanish: object): string[] {
  return Object.values(spanish).flatMap((value: unknown) => {
    if (typeof value !== 'string') return spanishLeft(screen, value as object);
    // Values and punctuation alone ("{{ course }}.") are the same in every language.
    if (!/\p{L}/u.test(value.replace(/\{\{\s*\w+\s*\}\}/g, ''))) return [];
    const pattern = value
      .split(/\{\{\s*\w+\s*\}\}/)
      .map(escape)
      .join('[^|]+?');
    return new RegExp(`(?<!\\p{L})${pattern}(?!\\p{L})`, 'u').test(screen) ? [value] : [];
  });
}

/** The texts of `spanish` that English writes differently, so that `spanishLeft` doesn't report shared words. */
export function differing(spanish: object, english: object): object {
  return Object.fromEntries(
    Object.entries(spanish).flatMap(([key, value]: [string, unknown]) => {
      const other = (english as Record<string, unknown>)[key];
      if (typeof value === 'object') return [[key, differing(value as object, other as object)]];
      return value === other ? [] : [[key, value]];
    }),
  );
}
