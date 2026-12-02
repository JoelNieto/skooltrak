/**
 * Layer 4: communication — the school board, group and course channels with read receipts and
 * private replies, assignment Q&A, parent–teacher conversations, and the school inbox.
 */
import { addDays, addMinutes, at, isSchoolDay, type Day } from './calendar';
import type { Ctx } from './context';
import type { DemoAssignment } from './academics';
import {
  ANNOUNCEMENTS,
  DM_THREADS,
  GROUP_POSTS,
  INBOX_CATEGORIES,
  INBOX_THREADS,
  PARENT_THREAD_REPLIES,
  STORY_THREADS,
  STUDENT_QUESTIONS,
  TEACHER_ANSWERS,
  TEACHER_THREAD_REPLIES,
  TOPICS,
} from './fixtures';
import type { DemoCourse, DemoFamily, DemoGroup, DemoStudent, DemoTeacher, DemoUser } from './world';

interface Member {
  user: DemoUser;
  kind: 'STUDENT' | 'PARENT';
  since: Date;
}

const happened = (ctx: Ctx, d: Date) => d <= ctx.cutoff;
const HOUR = 60;
const DAY = 24 * HOUR;

function guardiansWithLogin(family: DemoFamily) {
  return family.guardians.filter((g) => g.user);
}

function membersOf(ctx: Ctx, students: DemoStudent[], opts: { students: boolean; parents: boolean }): Member[] {
  const out = new Map<string, Member>();
  for (const s of students) {
    if (opts.students && s.user) out.set(s.user.id, { user: s.user, kind: 'STUDENT', since: s.createdAt });
    if (opts.parents) {
      for (const g of guardiansWithLogin(s.family)) {
        const since = s.family.children.reduce((min, c) => (c.createdAt < min ? c.createdAt : min), s.createdAt);
        if (!out.has(g.user!.id)) out.set(g.user!.id, { user: g.user!, kind: 'PARENT', since });
      }
    }
  }
  return [...out.values()];
}

/** Read receipts and confirmations for a post. */
function reads(ctx: Ctx, postId: string, postedAt: Date, members: Member[], authorId: string | null, requiresConfirmation: boolean): Date[] {
  const rng = ctx.rng;
  const readTimes: Date[] = [];
  for (const m of members) {
    if (m.user.id === authorId || m.since > postedAt) continue;
    const p = m.kind === 'PARENT' ? 0.86 : 0.68;
    if (!rng.chance(p)) continue;
    const readAt = addMinutes(postedAt, Math.round(rng.weighted([[rng.int(5, 120), 55], [rng.int(120, DAY), 35], [rng.int(DAY, 3 * DAY), 10]] as const)));
    if (!happened(ctx, readAt)) continue;
    const confirmedAt = requiresConfirmation && rng.chance(0.85) ? addMinutes(readAt, rng.int(0, 30)) : null;
    ctx.world.addRaw('channelPostRead', {
      postId,
      userId: m.user.id,
      readAt,
      confirmedAt: confirmedAt && happened(ctx, confirmedAt) ? confirmedAt : null,
    });
    readTimes.push(readAt);
  }
  return readTimes;
}

function post(ctx: Ctx, channelId: string, authorId: string, body: string, createdAt: Date, requiresConfirmation = false) {
  return ctx.world.add('channelPost', { channelId, authorId, body, requiresConfirmation, pinned: false, createdAt });
}

function channel(ctx: Ctx, c: Record<string, unknown>, createdAt: Date) {
  return ctx.world.add('channel', {
    organizationId: ctx.orgId,
    schoolId: ctx.schoolId,
    description: '',
    createdAt,
    updatedAt: createdAt,
    ...c,
  });
}

/** A random school day of the month, on or before the cutoff. */
function schoolDayIn(ctx: Ctx, month: number): Day | null {
  const days: Day[] = [];
  for (let d = 1; d <= 31; d++) {
    const day = `2026-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (new Date(`${day}T00:00:00Z`).getUTCMonth() + 1 !== month) break;
    if (isSchoolDay(day) && day <= ctx.cutoffDay) days.push(day);
  }
  return days.length ? ctx.rng.pick(days) : null;
}

// ── Channels ───────────────────────────────────────────────────────────────────────────────

export function buildChannels(ctx: Ctx, assignments: DemoAssignment[]): void {
  const rng = ctx.rng.fork('channels');
  const created = at('2026-02-20', '09:00');

  // School board: admin to every family and student.
  const board = channel(
    ctx,
    {
      scope: 'SCHOOL',
      name: 'Avisos del colegio',
      description: 'Comunicados oficiales de la dirección.',
      audienceStudents: true,
      audienceParents: true,
      studentsCanReply: false,
      parentsCanReply: false,
      replyVisibility: 'PRIVATE',
      createdById: ctx.admin.id,
    },
    created,
  );
  const everyone = membersOf(ctx, ctx.students, { students: true, parents: true });
  for (const [day, body, confirm] of ANNOUNCEMENTS) {
    const postedAt = at(day, `0${rng.int(7, 9)}:${rng.pick(['00', '15', '30', '45'])}`);
    if (!happened(ctx, postedAt)) continue;
    const p = post(ctx, board.id, ctx.admin.id, body, postedAt, confirm);
    reads(ctx, p.id, postedAt, everyone, ctx.admin.id, confirm);
  }

  for (const group of ctx.groups) buildGroupChannel(ctx, group, created);
  for (const course of ctx.courses.filter((c) => c.group.degree === 'PRE' && (c.subject === 'MAT' || c.subject === 'CIE'))) {
    buildCourseChannel(ctx, course, created);
  }
  buildAssignmentQuestions(ctx, assignments);
}

function buildGroupChannel(ctx: Ctx, group: DemoGroup, created: Date): void {
  const rng = ctx.rng;
  const teacher = group.homeroom;
  const students = ctx.students.filter((s) => s.group === group);
  const withStudents = group.degree === 'PRE';
  const ch = channel(
    ctx,
    {
      scope: 'CLASS_GROUP',
      classGroupId: group.id,
      studyPlanId: group.studyPlanId,
      name: withStudents ? group.name : `${group.name} · Acudientes`,
      description: `Avisos de ${group.name} de la maestra o maestro consejero.`,
      audienceStudents: withStudents,
      audienceParents: true,
      studentsCanReply: false,
      parentsCanReply: true,
      replyVisibility: 'PRIVATE',
      createdById: teacher.user.id,
    },
    created,
  );
  const members = membersOf(ctx, students, { students: withStudents, parents: true });
  const parents = members.filter((m) => m.kind === 'PARENT');
  const generic = GROUP_POSTS.filter((p) => !p.month);

  for (let month = 3; month <= 12; month++) {
    const planned = [...GROUP_POSTS.filter((p) => p.month === month), ...rng.sample(generic, rng.int(1, 2))];
    for (const tpl of planned) {
      const day = schoolDayIn(ctx, month);
      if (!day) continue;
      const postedAt = at(day, `${rng.int(13, 19)}:${rng.pick(['02', '20', '41', '55'])}`);
      if (!happened(ctx, postedAt)) continue;
      const body = tpl.body.replace('{group}', group.name);
      const p = post(ctx, ch.id, teacher.user.id, body, postedAt, !!tpl.confirm);
      reads(ctx, p.id, postedAt, members, teacher.user.id, !!tpl.confirm);

      // Private replies: a parent asks, the teacher answers in the same thread.
      if (rng.chance(0.3)) {
        for (const parent of rng.sample(parents, rng.int(1, 2))) {
          const askedAt = addMinutes(postedAt, rng.int(20, 8 * HOUR));
          if (!happened(ctx, askedAt) || parent.since > postedAt) continue;
          ctx.world.add('channelReply', { postId: p.id, authorId: parent.user.id, threadUserId: parent.user.id, body: rng.pick(PARENT_THREAD_REPLIES), createdAt: askedAt });
          const answeredAt = addMinutes(askedAt, rng.int(30, 14 * HOUR));
          if (happened(ctx, answeredAt) && rng.chance(0.85)) {
            ctx.world.add('channelReply', { postId: p.id, authorId: teacher.user.id, threadUserId: parent.user.id, body: rng.pick(TEACHER_THREAD_REPLIES), createdAt: answeredAt });
          }
        }
      }
    }
  }
}

function buildCourseChannel(ctx: Ctx, course: DemoCourse, created: Date): void {
  const rng = ctx.rng;
  const students = ctx.students.filter((s) => s.group === course.group);
  const ch = channel(
    ctx,
    {
      scope: 'COURSE',
      courseId: course.id,
      name: course.name,
      description: `Canal del curso ${course.name}.`,
      audienceStudents: true,
      audienceParents: false,
      studentsCanReply: true,
      parentsCanReply: false,
      replyVisibility: 'PUBLIC',
      createdById: course.teacher.user.id,
    },
    created,
  );
  const members = membersOf(ctx, students, { students: true, parents: false });
  const topics = TOPICS[course.subject];
  let i = course.level;
  for (let month = 3; month <= 12; month++) {
    for (let k = 0; k < rng.int(2, 3); k++) {
      const day = schoolDayIn(ctx, month);
      if (!day) continue;
      const postedAt = at(day, `${rng.int(12, 17)}:${rng.pick(['10', '25', '40'])}`);
      if (!happened(ctx, postedAt)) continue;
      const topic = topics[i++ % topics.length];
      const body = rng.pick([
        `Esta semana trabajamos ${topic.toLowerCase()}. Les dejo la guía en los archivos del curso.`,
        `Repaso para la prueba: ${topic.toLowerCase()}. Traigan dudas a la clase.`,
        `Buen trabajo hoy con ${topic.toLowerCase()}. Practiquen los ejercicios del libro.`,
      ]);
      const p = post(ctx, ch.id, course.teacher.user.id, body, postedAt);
      reads(ctx, p.id, postedAt, members, course.teacher.user.id, false);
      if (rng.chance(0.35) && members.length) {
        const asker = rng.pick(members);
        const askedAt = addMinutes(postedAt, rng.int(30, 6 * HOUR));
        if (happened(ctx, askedAt) && asker.since <= postedAt) {
          ctx.world.add('channelReply', { postId: p.id, authorId: asker.user.id, threadUserId: null, body: rng.pick(STUDENT_QUESTIONS), createdAt: askedAt });
          const answeredAt = addMinutes(askedAt, rng.int(20, 10 * HOUR));
          if (happened(ctx, answeredAt)) {
            ctx.world.add('channelReply', { postId: p.id, authorId: course.teacher.user.id, threadUserId: null, body: rng.pick(TEACHER_ANSWERS), createdAt: answeredAt });
          }
        }
      }
    }
  }
}

function buildAssignmentQuestions(ctx: Ctx, assignments: DemoAssignment[]): void {
  const rng = ctx.rng.fork('assignment-qa');
  for (const a of assignments) {
    if (!a.requireSubmission || a.course.group.degree !== 'PRE' || !rng.chance(0.15)) continue;
    const students = ctx.students.filter((s) => s.group === a.course.group && s.user);
    const posts = ctx.world.rows.get('channelPost')!;
    const pinned = posts.find((p) => p.channelId === a.channelId && p.pinned);
    if (!pinned || !students.length) continue;
    for (const s of rng.sample(students, rng.int(1, 2))) {
      const askedAt = addMinutes(a.createdAt, rng.int(2 * HOUR, 2 * DAY));
      if (!happened(ctx, askedAt) || askedAt > a.due) continue;
      const qi = rng.int(0, STUDENT_QUESTIONS.length - 1);
      ctx.world.add('channelReply', { postId: pinned.id, authorId: s.user!.id, threadUserId: null, body: STUDENT_QUESTIONS[qi], createdAt: askedAt });
      const answeredAt = addMinutes(askedAt, rng.int(30, 12 * HOUR));
      if (happened(ctx, answeredAt)) {
        ctx.world.add('channelReply', { postId: pinned.id, authorId: a.course.teacher.user.id, threadUserId: null, body: TEACHER_ANSWERS[qi], createdAt: answeredAt });
      }
    }
  }
}

// ── Parent–teacher conversations ───────────────────────────────────────────────────────────

interface Thread {
  id: string;
  staff: DemoUser;
  parent: DemoUser;
  messages: Array<{ from: 'P' | 'T'; at: Date }>;
}

export function buildDirect(ctx: Ctx): void {
  const rng = ctx.rng.fork('direct');
  const threads = new Map<string, Thread>();

  /** One conversation per (teacher, parent, student), like direct.service.ts. */
  const thread = (teacher: DemoTeacher, parent: DemoUser, student: DemoStudent, starter: 'P' | 'T', startedAt: Date): Thread => {
    const key = `${teacher.user.id}|${parent.id}|${student.id}`;
    let t = threads.get(key);
    if (!t) {
      const row = ctx.world.add('directConversation', {
        organizationId: ctx.orgId,
        kind: 'TEACHER',
        staffUserId: teacher.user.id,
        parentUserId: parent.id,
        studentId: student.id,
        startedById: starter === 'P' ? parent.id : teacher.user.id,
        status: 'OPEN',
        lastMessageAt: startedAt,
        createdAt: startedAt,
      });
      t = { id: row.id, staff: teacher.user, parent, messages: [] };
      threads.set(key, t);
    }
    return t;
  };

  const say = (t: Thread, messages: ReadonlyArray<readonly ['P' | 'T', string]>, start: Date, student: DemoStudent, gaps: [number, number] = [10, 20 * HOUR]) => {
    let when = start;
    for (const [from, text] of messages) {
      if (!happened(ctx, when)) break;
      ctx.world.add('directMessage', {
        conversationId: t.id,
        senderId: from === 'P' ? t.parent.id : t.staff.id,
        body: text.replace('{student}', student.firstName),
        createdAt: when,
      });
      t.messages.push({ from, at: when });
      when = addMinutes(when, rng.int(gaps[0], gaps[1]));
    }
  };

  // Story conversations.
  const story = (familyKey: string, teacherKey: string) => {
    const family = ctx.families.find((f) => f.key === familyKey);
    const parent = family?.guardians.find((g) => g.user)?.user;
    const teacher = ctx.teachers.get(teacherKey);
    if (!family || !parent || !teacher) return null;
    return { family, parent, teacher, student: family.children[0] };
  };
  const ortega = story('ortega', 'ricardo');
  if (ortega) {
    const t = thread(ortega.teacher, ortega.parent, ortega.student, 'T', at('2026-05-07', '13:10'));
    say(t, STORY_THREADS.ortegaMathT1, at('2026-05-07', '13:10'), ortega.student);
    say(t, STORY_THREADS.ortegaMathT2, at('2026-08-27', '14:05'), ortega.student);
    say(t, STORY_THREADS.ortegaMathT3, at('2026-11-13', '18:20'), ortega.student);
  }
  const mora = story('mora', 'itzel');
  if (mora) {
    const t = thread(mora.teacher, mora.parent, mora.student, 'T', at('2026-04-17', '12:40'));
    say(t, STORY_THREADS.moraAbsencesT1, at('2026-04-17', '12:40'), mora.student);
    say(t, STORY_THREADS.moraAbsencesT3, at('2026-11-24', '12:50'), mora.student, [HOUR * 5, HOUR * 6]);
  }
  const batista = story('batista', 'ricardo');
  if (batista) {
    // Always about a day before the cutoff, so the teacher sees it waiting for an answer.
    const evening = at(addDays(ctx.cutoffDay, -1), '19:40');
    const sent = ctx.cutoff.getTime() - evening.getTime() < 3 * DAY * 60_000 ? evening : addMinutes(ctx.cutoff, -3 * HOUR);
    const valeria = batista.family.children.find((c) => c.level >= 7) ?? batista.student;
    const t = thread(batista.teacher, batista.parent, valeria, 'P', sent);
    say(t, STORY_THREADS.batistaRecent, sent, valeria);
  }

  // Everyday conversations.
  const families = ctx.families.filter((f) => !['ortega', 'mora', 'batista'].includes(f.key) && f.guardians.some((g) => g.user));
  for (let n = 0; n < 45; n++) {
    const family = rng.pick(families);
    const parent = family.guardians.find((g) => g.user)!.user!;
    const student = rng.pick(family.children);
    const courses = ctx.courses.filter((c) => c.group === student.group);
    const teacher = student.group.degree === 'PRI' && rng.chance(0.7) ? student.group.homeroom : rng.pick(courses).teacher;
    const month = rng.int(3, 11);
    const day = schoolDayIn(ctx, month);
    if (!day) continue;
    const tpl = rng.pick(DM_THREADS);
    const start = at(day, `${rng.int(6, 20)}:${rng.pick(['03', '17', '29', '44'])}`);
    if (!happened(ctx, start)) continue;
    const t = thread(teacher, parent, student, tpl.starter, start);
    say(t, tpl.messages, start, student);
  }

  // Last message and read markers.
  for (const t of threads.values()) {
    t.messages.sort((a, b) => a.at.getTime() - b.at.getTime());
    const last = t.messages[t.messages.length - 1];
    if (!last) continue;
    const lastBy = (who: 'P' | 'T') => [...t.messages].reverse().find((m) => m.from === who)?.at ?? null;
    const fresh = ctx.cutoff.getTime() - last.at.getTime() < DAY * 60_000;
    const row = ctx.world.rows.get('directConversation')!.find((r) => r.id === t.id)!;
    row.lastMessageAt = last.at;
    // The other side has read it, unless it is recent.
    row.staffLastReadAt = last.from === 'P' && fresh ? lastBy('T') : last.at;
    row.parentLastReadAt = last.from === 'T' && fresh ? lastBy('P') : last.at;
  }
}

// ── School inbox (Personal de la escuela) ──────────────────────────────────────────────────

export function buildInbox(ctx: Ctx): void {
  const rng = ctx.rng.fork('inbox');
  const w = ctx.world;
  const created = at('2026-02-20', '09:30');
  const handlers = [ctx.secretary, ctx.admin];
  for (const h of handlers) {
    w.add('schoolInboxHandler', { schoolId: ctx.schoolId, userId: h.id, addedById: ctx.admin.id, createdAt: created });
  }
  const defaults: Record<string, DemoUser | null> = {
    'Pagos y facturación': ctx.admin,
    'Secretaría académica': ctx.secretary,
    'Certificados y documentos': ctx.secretary,
    Otros: null,
  };
  const categories = new Map<string, string>();
  INBOX_CATEGORIES.forEach((name, position) => {
    const c = w.add('schoolInboxCategory', { schoolId: ctx.schoolId, name, position, active: true, defaultAssigneeUserId: defaults[name]?.id ?? null, createdAt: created, updatedAt: created });
    categories.set(name, c.id);
  });

  const families = ctx.families.filter((f) => f.guardians.some((g) => g.user));
  const cases = [...INBOX_THREADS, ...rng.sample(INBOX_THREADS, 8), ...rng.sample(INBOX_THREADS, 6)];
  cases.forEach((tpl, i) => {
    const family = tpl.subject === 'Arreglo de pago' ? (ctx.families.find((f) => f.key === 'ortega') ?? rng.pick(families)) : rng.pick(families);
    const parent = family.guardians.find((g) => g.user)!.user!;
    const student = rng.pick(family.children);
    // The last three cases are recent and still open.
    const recent = i >= cases.length - 3;
    const start = recent
      ? addMinutes(ctx.cutoff, -rng.int(2 * HOUR, 3 * DAY))
      : (() => {
          const day = schoolDayIn(ctx, rng.int(3, 11));
          return day ? at(day, `${rng.int(7, 19)}:${rng.pick(['08', '22', '37', '51'])}`) : null;
        })();
    if (!start || !happened(ctx, start)) return;
    const assignee = recent && i === cases.length - 1 ? null : (defaults[tpl.category] ?? ctx.secretary);
    const conv = w.add('directConversation', {
      organizationId: ctx.orgId,
      kind: 'SCHOOL_INBOX',
      schoolId: ctx.schoolId,
      subject: tpl.subject,
      categoryId: categories.get(tpl.category)!,
      assigneeUserId: assignee?.id ?? null,
      parentUserId: parent.id,
      studentId: student.id,
      startedById: parent.id,
      status: 'OPEN',
      lastMessageAt: start,
      parentLastReadAt: start,
      createdAt: start,
    });
    if (assignee) {
      const auto = defaults[tpl.category]?.id === assignee.id;
      w.add('directInboxEvent', { conversationId: conv.id, type: 'ASSIGNED', actorId: auto ? null : assignee.id, assigneeUserId: assignee.id, createdAt: auto ? start : addMinutes(start, rng.int(10, 90)) });
    }
    let when = start;
    let last = start;
    const messages = recent ? tpl.messages.slice(0, 1) : tpl.messages;
    for (const [from, body] of messages) {
      if (!happened(ctx, when)) break;
      w.add('directMessage', { conversationId: conv.id, senderId: from === 'P' ? parent.id : (assignee ?? ctx.secretary).id, body, createdAt: when });
      last = when;
      when = addMinutes(when, rng.int(15, 6 * HOUR));
    }
    conv.lastMessageAt = last;
    conv.parentLastReadAt = last;
    if (!recent) {
      const resolvedAt = addMinutes(last, rng.int(10, 3 * HOUR));
      if (happened(ctx, resolvedAt)) {
        const by = assignee ?? ctx.secretary;
        Object.assign(conv, { status: 'RESOLVED', resolvedAt, resolvedById: by.id });
        w.add('directInboxEvent', { conversationId: conv.id, type: 'RESOLVED', actorId: by.id, createdAt: resolvedAt });
      }
    }
    for (const h of handlers) {
      if (recent && (h !== assignee || rng.chance(0.5))) continue; // new cases still unread
      w.addRaw('directInboxRead', { conversationId: conv.id, userId: h.id, lastReadAt: last });
    }
  });
}
