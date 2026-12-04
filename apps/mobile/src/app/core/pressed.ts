/**
 * MOB-001-S09, FR-MOB-001.18: iOS's web view applies `:active` (the pressed look in styles.css) only
 * when the page listens for touches. An empty passive listener is enough and doesn't slow scrolling.
 */
export function enablePressedStates(doc: Document = document): void {
  doc.addEventListener('touchstart', () => undefined, { passive: true });
}
