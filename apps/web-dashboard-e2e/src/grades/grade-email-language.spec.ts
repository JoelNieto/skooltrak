import { APIRequestContext, expect, test } from '@playwright/test';
import { emailsTo } from '../support/emails';
import { data, E2E_PASSWORD } from '../support/fixtures';
import { removeColumns } from '../support/grades';

/**
 * LOC-001-S08: the email of a published grade in each guardian's language.
 * docs/product/slices/LOC-001-S08-school-emails.md
 *
 * In an organization of its own (see `data.gradeEmails`), read from the file the e2e API writes its emails to.
 * afterAll deletes the column it publishes.
 */
const fx = data.gradeEmails;

type Bearer = { Authorization: string };

async function bearerFor(request: APIRequestContext, email: string): Promise<Bearer> {
  const res = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

let gradeId: string | undefined;

test.afterAll(async ({ request }) => {
  await removeColumns(request, [gradeId], { admin: data.gradeEmails.admin.email });
});

test('a published grade reaches each guardian in their own language @FR-LOC-001.11 @BR-LOC-001.4', async ({ request }) => {
  const teacher = await bearerFor(request, fx.teacher.email);
  const list = (await (
    await request.get('/api/v1/courses', { headers: teacher, params: { search: fx.course.name, pageSize: 10 } })
  ).json()) as { data: { id: string; name: string }[] };
  const course = list.data.find((c) => c.name === fx.course.name);
  if (!course) throw new Error('grade email course not seeded');
  const { periodId } = (await (await request.get(`/api/v1/gradebook/${course.id}`, { headers: teacher })).json()) as {
    periodId: string | null;
  };
  if (!periodId) throw new Error('no current period for the grade email course');
  // Not the gradebook's `buckets`: it lists only those with a column in the period, and this course has none yet.
  const [bucket] = (await (
    await request.get(`/api/v1/grade-buckets/by-course/${course.id}`, { headers: teacher })
  ).json()) as { id: string }[];
  if (!bucket) throw new Error('grade email course has no grade bucket seeded');

  const { spanishGuardian, englishGuardian } = fx;
  // The file outlives a run: count before publishing.
  const spanishBefore = emailsTo(spanishGuardian.email).length;
  const englishBefore = emailsTo(englishGuardian.email).length;
  const title = 'Ensayo E2E';
  const res = await request.post('/api/v1/grades', {
    headers: teacher,
    data: {
      title,
      courseId: course.id,
      bucketId: bucket.id,
      periodId,
      date: new Date().toISOString(),
      published: true,
    },
  });
  expect(res.ok()).toBeTruthy();
  gradeId = ((await res.json()) as { id: string }).id;

  await expect.poll(() => emailsTo(spanishGuardian.email).length).toBe(spanishBefore + 1);
  await expect.poll(() => emailsTo(englishGuardian.email).length).toBe(englishBefore + 1);

  const spanish = emailsTo(spanishGuardian.email).slice(-1)[0];
  expect(spanish.subject).toBe(`Nueva calificación de ${fx.student.firstName} en ${fx.course.name}`);
  expect(spanish.html).toContain('<html lang="es"');

  const english = emailsTo(englishGuardian.email).slice(-1)[0];
  expect(english.subject).toBe(`New grade for ${fx.student.firstName} in ${fx.course.name}`);
  expect(english.html).toContain('<html lang="en"');
});
