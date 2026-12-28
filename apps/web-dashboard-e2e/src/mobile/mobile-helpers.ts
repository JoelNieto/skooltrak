import { expect, Locator, Page } from '@playwright/test';
import { E2E_PASSWORD } from '../support/fixtures';

/** Signs in through the app's sign-in screen and returns the session token the API issued. */
export async function signIn(page: Page, email: string, password = E2E_PASSWORD): Promise<string | null> {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/auth/sign-in/email'));
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  const body = (await (await response).json().catch(() => null)) as { token?: string } | null;
  return body?.token ?? null;
}

/**
 * Navigates inside the running app (a reload would drop the in-memory session the browser build
 * uses instead of the phone's secure storage).
 */
export async function navigateInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((url) => {
    history.pushState({}, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, path);
}

/**
 * Waits until no screen transition is running (MOB-001-S08): during one, the page is covered by
 * its snapshots, so presses and hit tests don't reach the screen's controls.
 */
export async function transitionsDone(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    try {
      return !document.documentElement.matches(':active-view-transition');
    } catch {
      return true;
    }
  });
}

/** MOB-005: the header pill of Inicio, Cursos, Tareas and Horario (the screen's child switcher). */
export function childPill(page: Page): Locator {
  return page.locator('mob-child-switcher-sheet ui-selector-pill button');
}

/**
 * Goes to the Cursos tab and waits until that screen is on: the screen being left has its own child
 * pill until then, and a sheet opened from it goes away with it.
 */
export async function goToCursos(page: Page): Promise<void> {
  await page.getByTestId('courses-tab').click();
  await expect(page).toHaveURL(/\/courses(\?|$)/);
  await expect(page.getByRole('heading', { level: 1, name: 'Cursos' })).toBeVisible();
  await transitionsDone(page);
}

/** Opens the child switcher sheet from the pill and returns it. */
export async function openChildSwitcher(page: Page): Promise<Locator> {
  await transitionsDone(page);
  await childPill(page).click();
  const sheet = page.getByRole('dialog', { name: 'Ver información de' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Picks a child (or "Todos los hijos" on Inicio) in the switcher sheet; the sheet closes and the screen reloads. */
export async function chooseChild(page: Page, name: RegExp | string): Promise<void> {
  const sheet = await openChildSwitcher(page);
  await sheet.getByRole('radio', { name }).click();
  await expect(sheet).toBeHidden();
}

/** MOB-005-S03: *Escribir* in Mensajes opens the recipient sheet ("Nuevo mensaje") and returns it. */
export async function openRecipientSheet(page: Page): Promise<Locator> {
  await page.getByTestId('write').click();
  const sheet = page.getByRole('dialog', { name: 'Nuevo mensaje' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** The **Sobre** pill of a child (by first name) in the recipient sheet. */
export function aboutPill(sheet: Locator, firstName: string): Locator {
  return sheet.getByRole('group', { name: 'Sobre' }).getByRole('button', { name: firstName, exact: true });
}

/** MOB-003-S16: opens *Más* (the floating bar grows into the grid) and returns the grid, fully grown. */
export async function openMore(page: Page): Promise<Locator> {
  const button = page.getByTestId('more-tab');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const grid = page.getByTestId('more-grid');
  await grid.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return grid;
}

/** *Mi cuenta*, from its tile in the *Más* grid. */
export async function openAccount(page: Page): Promise<void> {
  await openMore(page);
  await page.getByTestId('more-account').click();
  await accountShown(page);
}

/** *Mi cuenta* is on screen and has stopped sliding in, so its controls can be pressed. */
export async function accountShown(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeVisible();
  await transitionsDone(page);
}
