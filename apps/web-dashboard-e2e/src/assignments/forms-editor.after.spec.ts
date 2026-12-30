import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas, storageStatePath } from '../support/fixtures';

/**
 * COM-005-S09 (docs/product/slices/COM-005-S09-forms-editor.md): the details editor of the assignment form
 * shows its placeholder, checks spelling, has the grouped toolbar and stores what the teacher types as HTML.
 * An `after` spec: publishing the assignment adds one (and its Q&A channel) that other specs would count.
 */
const TITLE = 'Editor de formularios S09 E2E';

async function courseId(request: APIRequestContext): Promise<string> {
  const login = await request.post('/api/v1/auth/login', { data: { email: personas.teacher.email, password: E2E_PASSWORD } });
  const headers = { Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  const list = (await (
    await request.get('/api/v1/courses', { headers, params: { search: data.courses.teacherOwn.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  return list.data.find((c) => c.name === data.courses.teacherOwn.name)!.id;
}

test.describe('Forms editor @FR-COM-005.21', () => {
  test.use({ storageState: storageStatePath('teacher') });

  test('the assignment form editor has a placeholder, spellcheck, grouped toolbar and saves bold text @FR-COM-005.21', async ({
    page,
    request,
  }) => {
    await page.goto(`/courses/${await courseId(request)}`);
    await page.getByRole('button', { name: 'Nueva asignación' }).click();

    const dialog = page.getByRole('dialog');
    const editor = dialog.locator('lib-text-editor .tiptap');
    await expect(editor).toBeVisible();
    await expect(editor.locator('p.is-editor-empty')).toHaveAttribute('data-placeholder', 'Instrucciones para los estudiantes');
    await expect(editor).toHaveAttribute('spellcheck', 'true');

    const toolbar = dialog.getByRole('toolbar', { name: 'Formato del texto' });
    for (const name of ['Negrita', 'Cursiva', 'Tachado', 'Subrayado', 'Lista', 'Lista numerada', 'Título 2', 'Título 3', 'Cita']) {
      await expect(toolbar.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(toolbar.getByRole('separator')).toHaveCount(3);
    for (const name of [/Encabezado 1/, /Encabezado 4/, /Encabezado 5/, /Destacado/, /Código/]) {
      await expect(toolbar.getByRole('button', { name })).toHaveCount(0);
    }

    await dialog.getByPlaceholder('Ej.: Lectura del capítulo 3').fill(TITLE);
    // The list of teachers needs the school's organization, which comes with `GET /me/schools`.
    await dialog
      .getByRole('combobox', { name: /^Profesor/ })
      .selectOption({ label: `${personas.teacher.firstName} ${personas.teacher.lastName}` });
    await editor.click();
    await toolbar.getByRole('button', { name: 'Negrita', exact: true }).click();
    await expect(toolbar.getByRole('button', { name: 'Negrita', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.type('Lean el capítulo 3');

    const saved = page.waitForResponse((r) => r.url().endsWith('/api/v1/assignments') && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Publicar asignación' }).click();
    const response = await saved;
    expect(response.ok(), await response.text()).toBeTruthy();
    expect((response.request().postDataJSON() as { details: string }).details).toBe('<p><strong>Lean el capítulo 3</strong></p>');
    await expect(page.getByText('Asignación publicada')).toBeVisible();
  });
});
