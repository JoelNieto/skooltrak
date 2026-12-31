import { expect, test } from '@playwright/test';
import { data, E2E_PASSWORD } from '../support/fixtures';

/**
 * A new account creates its school and goes through the five steps of the setup wizard with each step's main button.
 * The school belongs to an organization of its own (`data.setupWizard`). It runs once per seeded database: afterwards
 * the account has a school.
 */
const fx = data.setupWizard;

test.describe('New school setup wizard', () => {
  // The account has no school only once, so a retry could not start over.
  test.describe.configure({ retries: 0 });

  test('creates a school and finishes the five steps', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill(fx.founder.email);
    await page.getByRole('textbox', { name: 'Contraseña' }).fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();

    await page.getByRole('link', { name: /Crear una Escuela/ }).click();
    await page.getByLabel('Nombre de la Escuela').fill(fx.school.name);
    await page.getByLabel('Nombre Corto / Siglas').fill(fx.school.shortName);
    await page.getByLabel(/Entiendo que estoy configurando/).check();
    await page.getByRole('button', { name: 'Crear Escuela y Continuar' }).click();

    // 1. School
    await expect(page.getByRole('heading', { name: 'Configura tu Escuela' })).toBeVisible();
    await page.getByRole('button', { name: 'Guardar y Continuar' }).click();

    // 2. Level
    await expect(page.getByRole('heading', { name: 'Crea tu Primer Nivel Académico' })).toBeVisible();
    await page.getByLabel('Nombre del Nivel').fill(fx.degree.name);
    await page.getByLabel('Nombre Corto / Siglas').fill(fx.degree.shortName);
    await page.getByRole('button', { name: 'Guardar y Continuar' }).click();

    // 3. Study plans
    await expect(page.getByRole('heading', { name: 'Configura Planes de Estudio' })).toBeVisible();
    await page.getByLabel('Nivel Académico').selectOption({ label: fx.degree.name });
    await page.getByRole('button', { name: 'Crear y Continuar' }).click();

    // 4. Course. A new school has no subjects, so it creates one from the picker.
    await expect(page.getByRole('heading', { name: 'Crea tu Primer Curso' })).toBeVisible();
    await page.getByLabel('Plan de Estudio').selectOption({ index: 1 });
    await page.getByLabel('Asignatura').click();
    await page.getByLabel('Asignatura').fill(fx.subject);
    await page.getByRole('option', { name: /Crear asignatura/ }).click();
    // The input already holds the typed name, so only the toast shows that the subject was really created.
    await expect(page.getByText(`Asignatura "${fx.subject}" creada`)).toBeVisible();
    await expect(page.getByLabel('Asignatura')).toHaveValue(fx.subject);
    await page.getByRole('button', { name: 'Guardar y Continuar' }).click();

    // 5. Group
    await expect(page.getByRole('heading', { name: 'Crea Grupos de Estudiantes' })).toBeVisible();
    await page.getByLabel('Plan de Estudio').selectOption({ index: 1 });
    await page.getByLabel('Nombre del Grupo').fill(fx.group);
    const saved = page.waitForResponse(
      (response) => response.url().endsWith('/api/v1/class-groups') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Finalizar', exact: true }).click();
    const group = await saved;
    expect(group.ok(), await group.text()).toBeTruthy();

    await expect(page).toHaveURL(/\/home$/);
    const token = await page.evaluate(() => localStorage.getItem('access_token'));
    const groups = await page.request.get('/api/v1/class-groups', { headers: { Authorization: `Bearer ${token}` } });
    expect(((await groups.json()) as { data: { name: string }[] }).data.map((g) => g.name)).toEqual([fx.group]);
  });
});
