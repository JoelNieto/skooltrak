/** Helpers for specs of screens with the child switcher pill (MOB-005-S02). Not part of the app bundle. */

/** The header pill: its text is the current choice ("Ana", "Todos los hijos"). */
export function switcherPill(el: HTMLElement): HTMLButtonElement | null {
  return el.querySelector<HTMLButtonElement>('ui-selector-pill button');
}

/** The switcher's rows; the sheet is in the DOM from the start, so open it first to act on them. */
export function switcherRows(el: HTMLElement): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>('ui-child-switcher-sheet [role="radiogroup"] button[role="radio"]')];
}

/** The row named `text` (the start of its accessible name). */
export function switcherRow(el: HTMLElement, text: string): HTMLButtonElement | undefined {
  return switcherRows(el).find((r) => (r.getAttribute('aria-label') ?? r.textContent ?? '').startsWith(text));
}
