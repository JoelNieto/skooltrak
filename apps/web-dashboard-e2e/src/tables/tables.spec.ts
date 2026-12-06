import { expect, test } from '@playwright/test';
import { storageStatePath } from '../support/fixtures';

/**
 * DSG-001-S07 — web tables: dense rows, right-aligned tabular numbers, statuses as dot plus text.
 * docs/product/slices/DSG-001-S07-web-tables.md
 */
test.describe('Tables', () => {
  test.describe('as admin', () => {
    test.use({ storageState: storageStatePath('admin') });

    test('Estudiantes rows are dense: 14px text, at most 40px tall @FR-DSG-001.11', async ({ page }) => {
      await page.goto('/students');
      const cell = page.locator('table.ui-table tbody tr td').first();
      await expect(cell).toBeVisible();
      await expect(cell).toHaveCSS('font-size', '14px');
      const box = await page.locator('table.ui-table tbody tr').first().boundingBox();
      expect(box?.height ?? Infinity).toBeLessThanOrEqual(40);
    });

    test('number columns are right-aligned with tabular figures @FR-DSG-001.11', async ({ page }) => {
      await page.goto('/financial-module/accounts');
      const rows = page.getByTestId('account-row');
      await expect(rows.first()).toBeVisible();

      await expect(page.getByRole('columnheader', { name: 'Por pagar' })).toHaveCSS('text-align', 'right');
      const cell = rows.first().locator('td.ui-num').first();
      await expect(cell).toHaveCSS('text-align', 'right');
      await expect(cell).toHaveCSS('font-variant-numeric', /tabular-nums/);
    });
  });

  test.describe('as teacher', () => {
    test.use({ storageState: storageStatePath('teacher') });

    test("a submission's Estado is a dot plus its label, with no pill @FR-DSG-001.11", async ({ page }) => {
      await page.goto('/home');
      await page
        .getByRole('region', { name: 'Asignaciones de la semana' })
        .getByRole('link', { name: /Proyecto E2E/ })
        .first()
        .click();
      await expect(page).toHaveURL(/\/assignments\//);

      const statuses = page.locator('table.ui-table tbody .ui-status');
      await expect(statuses.first()).toBeVisible();
      await expect(statuses.filter({ hasText: /^\s*(Entregado|Revisada|Pendiente)\s*$/ }).first()).toBeVisible();

      const first = statuses.first();
      await expect(first.locator('.ui-status-dot')).toHaveAttribute('aria-hidden', 'true');
      await expect(first).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(page.locator('table.ui-table tbody .badge', { hasText: /Entregado|Revisada|Pendiente/ })).toHaveCount(0);
    });
  });
});
