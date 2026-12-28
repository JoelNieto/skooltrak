import { expect, Page } from '@playwright/test';

/**
 * A manager's sidebar *Tienda*. It points to the buyer's store until the manage badge answers, so wait for the
 * manager's address before clicking.
 */
export async function openManagerStore(page: Page) {
  const link = page.getByRole('navigation').getByRole('link', { name: /^Tienda/ });
  await expect(link).toHaveAttribute('href', '/store/manage');
  await link.click();
}
