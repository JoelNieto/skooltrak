import { expect, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { signIn, chooseChild, childPill, openAccount, openMore, transitionsDone } from './mobile-helpers';

/**
 * MOB-003-S16: *Más* grows the floating bar into the grid of the family's screens. Read-only:
 * nothing is sent. docs/product/slices/MOB-003-S16-mas-grid.md
 */
const beto = `${data.relatedStudents[1]} E2E`;

async function paula(page: Page): Promise<void> {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
}

/**
 * The tabs share the bar's inner width in quarters and the grid is as wide as the bar. Guards
 * against a library class of the same name laying the bar out (DaisyUI's `.tabs`).
 */
async function expectBarFilled(page: Page): Promise<void> {
  const { inner, tabs, grid } = await page.locator('nav.tabs').evaluate((bar) => {
    const left = bar.getBoundingClientRect().left + bar.clientLeft;
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left - left, width: r.width };
    };
    return {
      inner: bar.clientWidth,
      tabs: [...bar.querySelectorAll('.tab')].map(box),
      grid: box(bar.querySelector('[data-testid="more-grid"]') as Element),
    };
  });
  expect(tabs).toHaveLength(4);
  // 6 px of padding at each end and 2 px between tabs.
  const quarter = (inner - 12 - 6) / 4;
  tabs.forEach((tab, i) => {
    expect(Math.abs(tab.width - quarter)).toBeLessThanOrEqual(1);
    expect(Math.abs(tab.left - (6 + i * (quarter + 2)))).toBeLessThanOrEqual(1);
  });
  expect(Math.abs(grid.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(grid.width - inner)).toBeLessThanOrEqual(1);
}

test('Más opens a grid in the bar, closed by Más, the scrim or Escape @FR-MOB-003.23', async ({ page }) => {
  await paula(page);
  const button = page.getByTestId('more-tab');
  const grid = page.getByTestId('more-grid');
  await expect(grid).toBeHidden();
  await expectBarFilled(page);

  await openMore(page);
  await expect(grid).toBeVisible();
  await expectBarFilled(page);
  // The same bar, with the tabs still at its bottom, on the same screen.
  await expect(page.locator('nav.tabs').getByTestId('more-grid')).toBeVisible();
  await expect(page.getByTestId('courses-tab')).toBeVisible();
  await expect(page).toHaveURL(/\/home$/);
  await button.click();
  await expect(grid).toBeHidden();

  await openMore(page);
  await page.getByTestId('more-scrim').click({ position: { x: 20, y: 20 } });
  await expect(grid).toBeHidden();

  await openMore(page);
  await page.keyboard.press('Escape');
  await expect(grid).toBeHidden();
  await expect(button).toBeFocused();

  // The current tab closes it too.
  await openMore(page);
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Inicio' }).click();
  await expect(grid).toBeHidden();
});

test('the bar floats over the page, and the last of it scrolls clear @FR-MOB-003.23', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 });
  await paula(page);
  await expect(page.getByRole('region', { name: 'Requiere tu atención · Todos' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tareas' })).toBeVisible();
  await transitionsDone(page);

  // Page content is under the bar, which doesn't reach the screen's edges.
  const under = await page.evaluate(() => {
    const bar = (document.querySelector('nav.tabs') as HTMLElement).getBoundingClientRect();
    const content = document.querySelector('main.content') as HTMLElement;
    return {
      left: bar.left,
      gap: window.innerHeight - bar.bottom,
      behind: document.elementsFromPoint(bar.left + bar.width / 2, bar.top + 8).some((el) => el !== content && content.contains(el)),
    };
  });
  expect(under.left).toBeGreaterThan(0);
  expect(under.gap).toBeGreaterThan(0);
  expect(under.behind).toBe(true);

  // At the end of the page, the last of the content is above the bar.
  await expect
    .poll(() =>
      page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const bar = (document.querySelector('nav.tabs') as HTMLElement).getBoundingClientRect();
        const controls = [...document.querySelectorAll('main.content a[href], main.content button')].filter(
          (el) => el.getClientRects().length > 0,
        );
        return Math.max(...controls.map((el) => el.getBoundingClientRect().bottom)) - bar.top;
      }),
    )
    .toBeLessThanOrEqual(0);
});

test('the grid’s tiles open Tareas and Horario on Inicio’s child, Notificaciones and Mi cuenta @FR-MOB-003.21', async ({ page }) => {
  await paula(page);
  // Inicio remembers Beto.
  await chooseChild(page, new RegExp(beto));
  await expect(page.getByTestId('schedule-link')).toBeVisible();

  const grid = await openMore(page);
  const tiles = grid.getByRole('list', { name: 'Más opciones' });
  // STO-001-S11 adds a Tienda tile while a child's school has a store, which other specs switch off and on.
  await expect(tiles.locator('a:not([data-testid="more-store"])')).toHaveText([/Tareas/, /Horario/, /Notificaciones/, /Mi cuenta/]);

  await page.getByTestId('more-tareas').click();
  await expect(grid).toBeHidden();
  await expect(page.getByTestId('week-range')).toBeVisible();
  await expect(childPill(page)).toContainText(beto.split(' ')[0]);

  await openMore(page);
  await page.getByTestId('more-schedule').click();
  await expect(page).toHaveURL(/\/schedule/);
  await expect(childPill(page)).toContainText(beto.split(' ')[0]);

  await openMore(page);
  await page.getByTestId('more-notifications').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeVisible();

  await openAccount(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeVisible();
  await expect(page.getByTestId('account')).toContainText(personas.parent.email);
});

test('Tareas’ back arrow returns to the screen the grid was opened from @FR-MOB-003.16 @FR-MOB-003.23', async ({ page }) => {
  await paula(page);
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();
  await openMore(page);
  await page.getByTestId('more-tareas').click();
  await expect(page.getByTestId('week-range')).toBeVisible();
  // Moving a week doesn't add steps to go back through.
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  await page.getByTestId('tareas-back').click();
  await expect(page).toHaveURL(/\/courses(\?.*)?$/);
});
