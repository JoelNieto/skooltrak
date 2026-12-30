import { expect, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { navigateInApp, signIn, transitionsDone, chooseChild, childPill, openMore, openAccount, accountShown, goToCursos } from './mobile-helpers';

/**
 * MOB-001-S06: the family app feels like a phone app. Read-only: nothing is sent.
 * docs/product/slices/MOB-001-S06-feels-like-a-phone-app.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const subject = data.subjects.teacherOwn;

/**
 * Controls on the screen whose tap area is under 44 × 44 points: a point 22 px from the centre in
 * each direction must still hit the control (its invisible tap layer counts). Links inside the
 * teacher's instructions are text, not controls, and are left out.
 */
async function smallTapTargets(page: Page, within = 'body'): Promise<string[]> {
  await transitionsDone(page);
  return page.evaluate(async (scope) => {
    const half = 21.5;
    const found: string[] = [];
    const root = document.querySelector(scope) as HTMLElement;
    const controls = [...root.querySelectorAll<HTMLElement>('a[href], button, [role="tab"], select')].filter(
      (el) => !el.closest('[data-testid="assignment-details"]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
    );
    for (const el of controls) {
      el.scrollIntoView({ block: 'center', inline: 'center' });
      await new Promise((r) => requestAnimationFrame(r));
      const r = el.getBoundingClientRect();
      if (!el.isConnected || (r.width === 0 && r.height === 0)) continue; // left with the previous screen
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const points: [number, number][] = [
        [cx - half, cy],
        [cx + half, cy],
        [cx, cy - half],
        [cx, cy + half],
      ];
      const missed = points.some(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return !hit || !(hit === el || el.contains(hit));
      });
      if (missed) {
        const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
        found.push(`${location.pathname} · ${label} (${Math.round(r.width)}×${Math.round(r.height)})`);
      }
    }
    window.scrollTo(0, 0);
    return found;
  }, within);
}

test('every control on the main screens has a 44-point tap area @NFR-touch-targets', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  const small: string[] = [];
  const check = async () => small.push(...(await smallTapTargets(page)));

  await expect(page.getByRole('region', { name: 'Requiere tu atención · Todos' })).toBeVisible();
  await check(); // Inicio, all children

  await goToCursos(page);
  await chooseChild(page, new RegExp(ana));
  await expect(page.getByRole('region', { name: 'Materias' }).getByRole('link').first()).toBeVisible();
  await check(); // Cursos

  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject }).click();
  await expect(page.getByTestId('course-detail')).toBeVisible();
  await expect(page.getByRole('tabpanel', { name: 'Tareas' }).getByRole('link').first()).toBeVisible();
  await check(); // a course

  await page.getByRole('tabpanel', { name: 'Tareas' }).getByRole('link').filter({ hasText: data.assignment.title }).click();
  await expect(page.getByTestId('assignment-status')).toBeVisible();
  await check(); // an assignment

  await page.goBack();
  await page.getByTestId('course-calendar').click();
  await expect(page.getByTestId('week-range')).toBeVisible();
  await check(); // Tareas

  await navigateInApp(page, '/schedule');
  await expect(page).toHaveURL(/\/schedule/);
  await expect(page.getByTestId('tareas')).toHaveCount(0);
  await expect(childPill(page)).toBeVisible();
  await check(); // Horario

  await page.getByTestId('messages-tab').click();
  await expect(page.getByRole('list', { name: 'Conversaciones' }).getByRole('listitem').first()).toBeVisible();
  await check(); // Mensajes

  await navigateInApp(page, '/notifications');
  // The list, or its empty state on a fresh database.
  await expect(page.getByRole('heading', { level: 1, name: 'Notificaciones' })).toBeVisible();
  await check(); // Notificaciones

  // The Más grid: only the bar is in reach while it is open.
  await openMore(page);
  small.push(...(await smallTapTargets(page, 'nav.tabs')));

  await page.getByTestId('more-account').click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('list', { name: 'Notificaciones' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The grid stays visible, clipping its tiles, while it closes.
  await expect(page.getByTestId('more-grid')).toBeHidden();
  await check(); // Mi cuenta

  expect(small).toEqual([]);
});

/** A finger pulling down from near the top of the screen, through Chromium's touch input. */
async function pullDown(page: Page, distance = 220): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const x = 200;
  const y = 160;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let d = 10; d <= distance; d += 15) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + d }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('pulling down from the top reloads the screen, and the spinner goes when it is done @FR-MOB-001.13', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  await expect(page.getByRole('list', { name: 'Conversaciones' }).getByRole('listitem').first()).toBeVisible();

  const reloaded = page.waitForRequest((req) => req.method() === 'GET' && /\/api\/v1\/communication\/channels(\?|$)/.test(req.url()));
  await pullDown(page);
  await reloaded;
  await expect(page.getByTestId('pull-indicator')).not.toHaveClass(/spinning/);
  // What was on screen stayed while it reloaded.
  await expect(page.getByRole('list', { name: 'Conversaciones' }).getByRole('listitem').first()).toBeVisible();

  // A short pull does nothing.
  let requests = 0;
  page.on('request', (req) => {
    if (/\/api\/v1\/communication\/channels(\?|$)/.test(req.url())) requests++;
  });
  await pullDown(page, 60);
  await page.waitForTimeout(500);
  expect(requests).toBe(0);
});

test('going back returns to where Paula had scrolled; a new screen starts at the top @FR-MOB-001.15', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 520 });
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await goToCursos(page);
  await chooseChild(page, new RegExp(ana));
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject }).click();

  const rows = page.getByRole('tabpanel', { name: 'Tareas' }).getByRole('link');
  const last = rows.last();
  await last.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(50);

  await last.click();
  await expect(page.getByTestId('assignment-status')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.goBack();
  await expect(page.getByTestId('course-detail')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(scrolled - 2);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(scrolled + 2);
});

/** Holds the mouse down in the middle of an element and returns its pressed look, then lets go elsewhere. */
async function pressedLook(page: Page, target: import('@playwright/test').Locator) {
  await transitionsDone(page);
  const box = await target.boundingBox();
  if (!box) throw new Error('not on screen');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const look = await target.evaluate((el) => {
    const s = getComputedStyle(el);
    return { shadow: s.boxShadow, transform: s.transform, filter: s.filter };
  });
  // Let go away from it, so nothing opens.
  await page.mouse.move(2, 2);
  await page.mouse.up();
  return look;
}

test('a row and a button show they are pressed while the finger is on them @FR-MOB-001.18', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await openMore(page);
  const row = page.getByTestId('more-tareas');
  await expect(row).toBeVisible();

  expect((await row.evaluate((el) => getComputedStyle(el).boxShadow)) === 'none').toBe(true);
  expect((await pressedLook(page, row)).shadow).toContain('inset');
  // Released: back to normal.
  expect(await row.evaluate((el) => getComputedStyle(el).boxShadow)).toBe('none');

  await page.getByTestId('more-account').click();
  await accountShown(page);
  const signOut = page.getByRole('button', { name: 'Cerrar sesión' });
  const pressed = await pressedLook(page, signOut);
  expect(pressed.transform).toMatch(/^matrix\(0\.97/);
  expect(pressed.filter).toContain('brightness');
});

test('with reduce motion on, a pressed button darkens but doesn’t shrink @FR-MOB-001.18', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, personas.parent.email);
  await openAccount(page);
  const pressed = await pressedLook(page, page.getByRole('button', { name: 'Cerrar sesión' }));
  expect(pressed.transform).toBe('none');
  expect(pressed.filter).toContain('brightness');
});

test('a list fades in, and a reload dims the screen but keeps the list @FR-MOB-001.19', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  const first = page.getByRole('list', { name: 'Conversaciones' }).getByRole('listitem').first();
  await expect(first).toBeVisible();
  expect(await first.evaluate((el) => getComputedStyle(el).animationName)).toBe('settle-in');

  // A slow reload: the screen dims, the list stays, and it comes back when the data arrives.
  await page.route(/\/api\/v1\/communication\/channels(\?|$)/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await pullDown(page);
  const content = page.locator('main.content');
  await expect(content).toHaveAttribute('aria-busy', 'true');
  await expect(first).toBeVisible();
  await expect(content).not.toHaveAttribute('aria-busy', /.*/, { timeout: 10_000 });
});

test('the page stretches past its ends with the phone’s own effect, except behind the Más grid @FR-MOB-001.22', async ({ page }) => {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  const overscroll = () => page.evaluate(() => [document.documentElement, document.body].map((el) => getComputedStyle(el).overscrollBehaviorY));
  expect(await overscroll()).toEqual(['auto', 'auto']);

  await openMore(page);
  expect((await overscroll())[0]).toBe('none');
});
