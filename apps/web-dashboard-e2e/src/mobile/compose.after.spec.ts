import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { E2E_API_PORT, E2E_MOBILE_PORT } from '../../scripts/e2e-env';
import { data, E2E_PASSWORD, personas } from '../support/fixtures';
import { aboutPill, navigateInApp, openRecipientSheet, signIn } from './mobile-helpers';

/**
 * MOB-003-S03: Paula answers Tomás in their conversation about Ana, replies under a post of a 7°A
 * families channel that lets parents reply, and from *Escribir* writes to Tomás and to the school's
 * office. An `after` spec: it writes messages, replies, channels and an inbox handler.
 * docs/product/slices/MOB-003-S03-responder.md
 */
test.describe.configure({ mode: 'serial' });

const API = `http://localhost:${E2E_API_PORT}/api`;
const COMM = `${API}/v1/communication`;
const REPLIES_CHANNEL = 'Feria de ciencias móvil E2E';
const QUIET_CHANNEL = 'Calendario móvil E2E';
const POST = '¿Alguna pregunta sobre la feria de ciencias? (MOB-003-S03)';
const QUIET_POST = 'El lunes no hay clases. (MOB-003-S03)';
const teacherName = `${personas.teacher.firstName} ${personas.teacher.lastName}`;
const staffName = `${personas.staff.firstName} ${personas.staff.lastName}`;
const ana = `${data.relatedStudents[0]} E2E`;

type Bearer = { Authorization: string };
let repliesChannelId: string;
let quietChannelId: string;
let postId: string;

async function webBearer(request: APIRequestContext, persona: keyof typeof personas): Promise<Bearer> {
  const res = await request.post(`${API}/v1/auth/login`, {
    data: { email: personas[persona].email, password: E2E_PASSWORD },
  });
  expect(res.ok()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}` };
}

async function phoneBearer(request: APIRequestContext, email: string): Promise<Bearer> {
  const res = await request.post(`${API}/auth/sign-in/email`, {
    headers: { Origin: `http://localhost:${E2E_MOBILE_PORT}` },
    data: { email, password: E2E_PASSWORD },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { Authorization: `Bearer ${((await res.json()) as { token: string }).token}` };
}

async function channelWithPost(
  request: APIRequestContext,
  teacher: Bearer,
  name: string,
  body: string,
  parentsCanReply: boolean,
) {
  const targets = (await (
    await request.get(`${COMM}/channels/targets?scope=CLASS_GROUP`, { headers: teacher })
  ).json()) as {
    id: string;
    name: string;
  }[];
  const group = targets.find((t) => t.name === data.classGroups.related);
  expect(group, '7°A is a target of the teacher').toBeTruthy();
  const created = await request.post(`${COMM}/channels`, {
    headers: teacher,
    data: {
      name,
      scope: 'CLASS_GROUP',
      targetId: group?.id,
      audienceStudents: false,
      audienceParents: true,
      parentsCanReply,
    },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const channelId = ((await created.json()) as { id: string }).id;
  const post = await request.post(`${COMM}/channels/${channelId}/posts`, { headers: teacher, data: { body } });
  expect(post.ok(), await post.text()).toBeTruthy();
  return { channelId, postId: ((await post.json()) as { id: string }).id };
}

/** Signs Paula in and opens Mensajes. */
async function mensajes(page: Page): Promise<void> {
  await signIn(page, personas.parent.email);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByTestId('messages-tab').click();
  await expect(page.getByTestId('messages')).toBeVisible();
}

test.beforeAll(async ({ request }) => {
  const teacher = await webBearer(request, 'teacher');
  ({ channelId: repliesChannelId, postId } = await channelWithPost(request, teacher, REPLIES_CHANNEL, POST, true));
  ({ channelId: quietChannelId } = await channelWithPost(request, teacher, QUIET_CHANNEL, QUIET_POST, false));

  // COM-004 BR .4: the school's inbox takes parent messages once it has a handler. The web inbox spec
  // adds Sofía when the whole suite runs; this makes sure of it when the mobile specs run alone.
  const paula = await phoneBearer(request, personas.parent.email);
  const { children } = (await (await request.get(`${API}/v1/home/parent/children`, { headers: paula })).json()) as {
    children: { name: string; school: { id: string } }[];
  };
  const schoolId = children.find((c) => c.name === ana)?.school.id;
  expect(schoolId).toBeTruthy();
  const admin = await webBearer(request, 'admin');
  const handlers = (await (
    await request.get(`${COMM}/inbox/schools/${schoolId}/handlers`, { headers: admin })
  ).json()) as {
    handlers: { userId: string; name: string }[];
    candidates: { userId: string; name: string }[];
  };
  if (!handlers.handlers.some((h) => h.name === staffName)) {
    const staff = handlers.candidates.find((c) => c.name === staffName);
    expect(staff, 'the office staff can handle the inbox').toBeTruthy();
    const added = await request.post(`${COMM}/inbox/schools/${schoolId}/handlers`, {
      headers: admin,
      data: { userId: staff?.userId },
    });
    expect(added.ok(), await added.text()).toBeTruthy();
  }
});

test('Paula answers the teacher in their conversation, and the teacher gets it @FR-MOB-003.6', async ({
  page,
  request,
}) => {
  const message = 'Gracias, lo revisamos hoy. (MOB-003-S03)';
  await mensajes(page);
  await page
    .getByRole('list', { name: 'Conversaciones' })
    .getByRole('listitem')
    .filter({ hasText: `Sobre ${ana}` })
    .filter({ hasText: teacherName })
    .click();
  await expect(page.getByTestId('direct')).toBeVisible();

  await page.getByRole('textbox', { name: 'Mensaje' }).fill(message);
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('log', { name: 'Mensajes' }).locator('[data-message]').last()).toContainText(message);
  await expect(page.getByRole('textbox', { name: 'Mensaje' })).toHaveValue('');

  const conversationId = page.url().split('/').pop() ?? '';
  const teacher = await webBearer(request, 'teacher');
  const seen = (await (await request.get(`${COMM}/direct/${conversationId}`, { headers: teacher })).json()) as {
    messages: { body: string }[];
  };
  expect(seen.messages[seen.messages.length - 1]?.body).toBe(message);
});

test('Paula replies under a channel post where parents may reply, and nowhere else @FR-MOB-003.5', async ({
  page,
  request,
}) => {
  const reply = '¿Podemos llevar la maqueta el viernes? (MOB-003-S03)';
  await mensajes(page);

  await navigateInApp(page, `/messages/channels/${repliesChannelId}`);
  const post = page.getByRole('list', { name: 'Publicaciones' }).getByRole('listitem').filter({ hasText: POST });
  await post.getByRole('button', { name: 'Responder' }).click();
  await expect(post.getByText('Solo tú y quienes administran el canal ven tus respuestas.')).toBeVisible();
  await post.getByRole('textbox', { name: 'Respuesta' }).fill(reply);
  await post.getByRole('button', { name: 'Enviar' }).click();
  await expect(post.locator('.reply.mine')).toContainText(reply);
  await expect(post.getByRole('button', { name: '1 respuesta · Responder' })).toBeVisible();

  const teacher = await webBearer(request, 'teacher');
  const threads = (await (
    await request.get(`${COMM}/channels/${repliesChannelId}/posts/${postId}/replies`, { headers: teacher })
  ).json()) as {
    member: { name: string } | null;
    replies: { body: string }[];
  }[];
  expect(threads.flatMap((t) => t.replies.map((r) => r.body))).toContain(reply);

  await navigateInApp(page, `/messages/channels/${quietChannelId}`);
  const quiet = page.getByRole('list', { name: 'Publicaciones' }).getByRole('listitem').filter({ hasText: QUIET_POST });
  await expect(quiet).toBeVisible();
  await expect(quiet.getByRole('button', { name: /Responder/ })).toHaveCount(0);
});

test('Escribir: Paula picks Ana and one of her teachers in the sheet, and the conversation opens ready to write @FR-MOB-003.14 @FR-MOB-005.15 @FR-COM-006.13', async ({
  page,
}) => {
  const message = '¿Podemos hablar del taller de Ana? (MOB-003-S03)';
  await mensajes(page);
  const sheet = await openRecipientSheet(page);

  await aboutPill(sheet, data.relatedStudents[0]).click();
  const tomas = sheet.getByRole('radio', { name: new RegExp(`^${teacherName}`) });
  await expect(tomas).toContainText(data.courses.teacherOwn.name);
  await tomas.click();
  await sheet.getByRole('button', { name: `Escribir a ${teacherName}` }).click();
  await expect(sheet).toBeHidden();

  // Paula and Tomás already talk about Ana (the first test): that conversation opens, the box ready.
  await expect(page).toHaveURL(/\/messages\/direct\/[^/]+$/);
  await expect(page.getByTestId('direct')).toContainText(teacherName);
  await page.getByRole('textbox', { name: 'Mensaje' }).fill(message);
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('log', { name: 'Mensajes' }).locator('[data-message]').last()).toContainText(message);
});

test('Escribir: Paula writes to Olga about Beto, a conversation that does not exist yet, inside the sheet @FR-COM-006.13 @BR-COM-006.7', async ({
  page,
  request,
}) => {
  // Tomás already talks with Paula about Beto in other specs, whatever the order. Olga teaches none of
  // Paula's children and no spec writes to her about one, so she is the teacher with no conversation
  // yet: she becomes the homeroom teacher of 7°A for this test (as in ASM-001-S08) and is cleared after.
  const message = '¿Cómo va Beto en ciencias? (COM-006-S06)';
  const olgaName = `${personas.otherTeacher.firstName} ${personas.otherTeacher.lastName}`;
  const admin = await webBearer(request, 'admin');
  const olga = await webBearer(request, 'otherTeacher');

  const existing = (await (await request.get(`${COMM}/direct`, { headers: olga })).json()) as {
    student: { name: string } | null;
  }[];
  expect(
    existing.filter((c) => c.student?.name === `${data.relatedStudents[1]} E2E`),
    `${olgaName} must have no conversation about ${data.relatedStudents[1]} before this test`,
  ).toEqual([]);

  const teachers = (await (
    await request.get(`${API}/v1/teachers`, { headers: admin, params: { search: personas.otherTeacher.firstName, pageSize: 10 } })
  ).json()) as { data: { id: string; firstName: string }[] };
  const olgaId = teachers.data.find((t) => t.firstName === personas.otherTeacher.firstName)?.id;
  expect(olgaId, `${olgaName} is a teacher`).toBeTruthy();
  const groups = (await (await request.get(`${API}/v1/class-groups`, { headers: admin, params: { pageSize: 50 } })).json()) as {
    data: { id: string; name: string }[];
  };
  const groupId = groups.data.find((g) => g.name === data.classGroups.related)?.id;
  expect(groupId, `${data.classGroups.related} exists`).toBeTruthy();
  const setHomeroom = (teacherId: string | null) =>
    request.patch(`${API}/v1/class-groups`, { headers: admin, data: { id: groupId, teacherId } });

  expect((await setHomeroom(olgaId as string)).ok()).toBeTruthy();
  try {
    await mensajes(page);
    const sheet = await openRecipientSheet(page);
    await aboutPill(sheet, data.relatedStudents[1]).click();
    await sheet.getByRole('radio', { name: new RegExp(`^${olgaName}`) }).click();
    await sheet.getByRole('button', { name: `Escribir a ${olgaName}` }).click();

    // No conversation about Beto yet: the sheet stays, folded to "Para · Olga · Cambiar", with the box focused.
    await expect(sheet).toBeVisible();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(sheet.getByTestId('recipient-para-name')).toHaveText(olgaName);
    await expect(sheet.getByText(`Solo lo ven tú y ${olgaName}.`)).toBeVisible();
    const box = sheet.getByRole('textbox', { name: 'Mensaje' });
    await expect(box).toBeFocused();
    const send = sheet.getByTestId('recipient-send');
    await expect(send).toBeDisabled();
    await box.fill(message);
    await send.click();

    // The conversation is created, the sheet closes and the conversation opens with the message.
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/messages\/direct\/[^/]+$/);
    const direct = page.getByTestId('direct');
    await expect(direct).toContainText(olgaName);
    await expect(page.getByRole('log', { name: 'Mensajes' }).locator('[data-message]').last()).toContainText(message);
  } finally {
    await setHomeroom(null);
  }
});

test('Escribir: Paula writes to the school’s office with a category and a subject, inside the sheet @FR-MOB-003.14 @FR-COM-006.13 @BR-COM-006.7', async ({
  page,
}) => {
  const subject = 'Constancia de estudios';
  await mensajes(page);
  const sheet = await openRecipientSheet(page);
  await aboutPill(sheet, data.relatedStudents[0]).click();
  await sheet.getByRole('radio', { name: /^Personal de la escuela/ }).click();
  await sheet.getByRole('button', { name: 'Escribir a la escuela' }).click();

  // The sheet folds to the school and asks for the category and the subject before the message.
  await expect(sheet.getByTestId('recipient-para-name')).toContainText('Personal de la escuela');
  await sheet.getByRole('radiogroup', { name: 'Categoría' }).getByRole('radio').first().click();
  await sheet.getByRole('textbox', { name: 'Asunto' }).fill(subject);
  await sheet
    .getByRole('textbox', { name: 'Mensaje' })
    .fill('¿Me pueden enviar una constancia de estudios de Ana? (MOB-003-S03)');
  await sheet.getByTestId('recipient-send').click();

  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/messages\/direct\/[^/]+$/);
  const direct = page.getByTestId('direct');
  await expect(direct.getByRole('heading', { name: 'Personal de la escuela' })).toBeVisible();
  await expect(direct).toContainText(subject);
  await expect(direct.getByTestId('inbox-status')).toHaveText('Recibido');
});
