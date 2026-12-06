import { expect, Locator, Page, test } from '@playwright/test';
import { data, personas } from '../support/fixtures';
import { signIn, transitionsDone } from './mobile-helpers';

/**
 * DSG-001-S05: the course page summarises. A deep header with the schedule as the link to Horario,
 * the teacher's photo when there is one, and the three numbers in one row without boxes.
 * Read-only. docs/product/slices/DSG-001-S05-course-summary.md
 */
const ana = `${data.relatedStudents[0]} E2E`;
const subject = data.subjects.teacherOwn;
const DETAIL = /\/api\/v1\/home\/parent\/child\/[^/]+\/courses\/[^/?]+(\?.*)?$/;
/** A 1x1 transparent PNG: loads without the network. */
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

interface Detail {
  student: { id: string };
  course: { color: string };
  schedule: unknown[];
  teacherImageUrl: string | null;
}

type Rgb = [number, number, number];

/** Resolves any CSS colour (hex, oklch, var) to sRGB by painting it on a canvas. */
async function resolved(page: Page, css: string): Promise<Rgb> {
  return page.evaluate((value) => {
    const probe = document.createElement('i');
    probe.style.color = value;
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b] as [number, number, number];
  }, css);
}

const luminance = ([r, g, b]: Rgb) => {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Opens Ana's course from Cursos. The detail response is read through the route so the test knows
 * her id and the course colour; `patch` changes what the page receives (a photo, a schedule).
 */
async function openCourse(page: Page, patch: (body: Detail) => void = () => undefined): Promise<Detail> {
  let seen: Detail | undefined;
  await page.route(DETAIL, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Detail;
    patch(body);
    seen = body;
    await route.fulfill({ response, json: body });
  });
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('courses-tab').click();
  await expect(page.getByTestId('courses')).toBeVisible();
  await page
    .getByRole('group', { name: 'Elegir hijo' })
    .getByRole('button', { name: new RegExp(ana) })
    .click();
  await page.getByRole('region', { name: 'Materias' }).getByRole('link').filter({ hasText: subject }).click();
  await expect(page.getByTestId('course-detail')).toBeVisible();
  await transitionsDone(page);
  if (!seen) throw new Error('the course detail was not requested');
  return seen;
}

test('the header sits on the deep shade, readable, and its schedule opens Horario for the child @FR-DSG-001.8 @FR-DSG-001.9', async ({
  page,
}) => {
  const detail = await openCourse(page, (body) => {
    if (!body.schedule.length)
      body.schedule = [{ weekday: 'MONDAY', startTime: '07:30', endTime: '08:15', location: '' }];
  });
  const header = page.getByTestId('course-detail').locator('header.head');
  await expect(header.getByRole('heading', { level: 1, name: subject, exact: true })).toBeVisible();

  const deep = await resolved(page, `var(--color-course-${detail.course.color.toLowerCase()}-deep)`);
  const background = await header.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect((await resolved(page, background)).join(',')).toBe(deep.join(','));
  const ink = await header.evaluate((el) => getComputedStyle(el).color);
  expect(contrast(await resolved(page, ink), deep)).toBeGreaterThanOrEqual(4.5);

  const link = page.getByTestId('course-schedule-link');
  await expect(link).toBeVisible();
  await expect(link).toHaveAccessibleName(/, ver horario$/);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/schedule\\?(.*&)?child=${detail.student.id}`));
  await expect(page.getByTestId('schedule')).toBeVisible();
});

test('the three numbers sit in one row without boxes @FR-DSG-001.8 @FR-DSG-001.9', async ({ page }) => {
  await openCourse(page);
  const items: Locator = page.getByRole('region', { name: 'Resumen del curso' }).locator('.figure');
  await expect(items).toHaveCount(3);

  const boxes = await items.evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      return {
        border: ['Top', 'Right', 'Bottom', 'Left'].map((side) =>
          style.getPropertyValue(`border-${side.toLowerCase()}-width`),
        ),
        background: style.backgroundColor,
        top: Math.round(node.getBoundingClientRect().top),
      };
    }),
  );
  for (const box of boxes) {
    expect(box.border).toEqual(['0px', '0px', '0px', '0px']);
    expect(box.background).toBe('rgba(0, 0, 0, 0)');
  }
  expect(new Set(boxes.map((b) => b.top)).size).toBe(1); // one row
});

test('the teacher card shows the photo when the API returns one @FR-DSG-001.8 @FR-DSG-001.9', async ({ page }) => {
  await openCourse(page, (body) => {
    body.teacherImageUrl = PIXEL;
  });
  const photo = page.getByTestId('teacher-avatar').locator('img');
  await expect(photo).toBeVisible();
  await expect(photo).toHaveAttribute('src', PIXEL);
});
