import { APIRequestContext, expect, test } from '@playwright/test';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';

/**
 * The course list is scoped by role: a parent lists only the courses their linked children are
 * enrolled in. `parent` is linked to Ana and Beto, enrolled in `teacher`'s course only; the
 * "Ciencias" course belongs to another study plan. Read-only.
 */

type Page = { data: { id: string; name: string }[]; meta: { total: number } };

async function listCourses(request: APIRequestContext, email: string, path = '/api/v1/courses?page=1&pageSize=50') {
  const login = await request.post('/api/v1/auth/login', { data: { email, password: E2E_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { accessToken } = (await login.json()) as { accessToken: string };
  return request.get(path, { headers: { Authorization: `Bearer ${accessToken}` } });
}

test.describe('Course list scope', () => {
  test("a parent lists only their children's courses", async ({ request }) => {
    const res = await listCourses(request, personas.parent.email);
    expect(res.status()).toBe(200);
    const body = (await res.json()) as Page;
    const names = body.data.map((c) => c.name);
    expect(names).toContain(data.courses.teacherOwn.name);
    expect(names).not.toContain(data.courses.otherTeachers.name);
    expect(body.meta.total).toBe(body.data.length);
  });

  test("the course count follows the parent's scope", async ({ request }) => {
    const res = await listCourses(request, personas.parent.email, '/api/v1/courses/count');
    expect(res.status()).toBe(200);
    expect(Number(await res.text())).toBe(1);
  });

  test("the lookups by school and by group follow the parent's scope", async ({ request }) => {
    const admin = await request.post('/api/v1/auth/login', { data: { email: personas.admin.email, password: E2E_PASSWORD } });
    const { accessToken } = (await admin.json()) as { accessToken: string };
    const headers = { Authorization: `Bearer ${accessToken}` };
    const courses = ((await (await request.get('/api/v1/courses?page=1&pageSize=50', { headers })).json()) as Page).data;
    const own = courses.find((c) => c.name === data.courses.teacherOwn.name) as { id: string; school?: { id: string } };
    const schoolId = own.school?.id;
    expect(schoolId).toBeTruthy();

    const bySchool = await listCourses(request, personas.parent.email, `/api/v1/courses/by-school/${schoolId}`);
    expect(bySchool.status()).toBe(200);
    const names = ((await bySchool.json()) as { name: string }[]).map((c) => c.name);
    expect(names).toContain(data.courses.teacherOwn.name);
    expect(names).not.toContain(data.courses.otherTeachers.name);

    const groups = (await (await request.get('/api/v1/class-groups?page=1&pageSize=50', { headers })).json()) as {
      data?: { id: string; name: string }[];
    };
    const group = groups.data?.find((g) => g.name === data.classGroups.related);
    expect(group, 'related group').toBeTruthy();
    const byGroup = await listCourses(request, personas.parent.email, `/api/v1/courses/by-group/${group?.id}`);
    expect(byGroup.status()).toBe(200);
    const groupNames = ((await byGroup.json()) as { name: string }[]).map((c) => c.name);
    expect(groupNames).toEqual([data.courses.teacherOwn.name]);
  });

  test('an admin still lists every course of the organization', async ({ request }) => {
    const res = await listCourses(request, personas.admin.email);
    expect(res.status()).toBe(200);
    const names = ((await res.json()) as Page).data.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining([data.courses.teacherOwn.name, data.courses.otherTeachers.name]));
  });
});
