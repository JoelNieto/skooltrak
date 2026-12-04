/**
 * MOB-001-S04: the full-screen layout of the account deletion screens (no school header, no tabs),
 * the same as the web-only screen.
 */
export const DELETION_PAGE_STYLES = `
  :host {
    display: block;
    min-height: 100dvh;
    background: var(--ui-surface-0);
    color: var(--ui-ink-strong);
  }
  .screen {
    box-sizing: border-box;
    max-width: 28rem;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 1rem) 1.5rem calc(env(safe-area-inset-bottom) + 2rem);
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .badge {
    margin-top: 2rem;
    width: 3rem;
    height: 3rem;
    display: grid;
    place-items: center;
    border-radius: 9999px;
    border: 1px solid var(--ui-line);
    background: var(--ui-surface-1);
    font-size: 1.25rem;
  }
  .title {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.5rem;
    line-height: 1.2;
  }
  .body {
    margin: 0;
    color: var(--ui-ink-muted);
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 1rem;
  }
  .error {
    margin: 0;
    color: var(--color-error);
    font-size: 0.875rem;
  }
`;
