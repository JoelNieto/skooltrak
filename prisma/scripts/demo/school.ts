/**
 * Layer 1 and 2: the organization, the school's academic structure, and its people.
 */
import { faker } from '@faker-js/faker/locale/es';
import { addDays, at, weekday, type Day } from './calendar';
import { formatStudentCode } from '../../../apps/dashboard-backend/src/app/students/student-code';
import { emailFor, type Ctx } from './context';
import {
  BUCKETS,
  DEGREES,
  GRADE_METRIC,
  HABIT_METRICS,
  LEVELS,
  ORGANIZATION,
  ORG_SLUG,
  SCHOOL,
  SLOTS,
  STAFF,
  STORY_FAMILIES,
  SUBJECTS,
  TEACHERS,
  TERMS,
  WEEKLY_LOAD,
  type PayerProfile,
  type StudentProfile,
  type SubjectKey,
} from './fixtures';
import type { DemoCourse, DemoFamily, DemoGroup, DemoGuardian, DemoStudent, DemoTeacher, DemoUser } from './world';

const SCHOOL_CREATED = at('2026-01-12', '09:00');
const STAFF_JOINED = at('2026-01-19', '08:30');
const TEACHERS_JOINED = at('2026-02-16', '08:00');
const YEAR_START: Day = TERMS[0].start;

export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '');
}

const usedLocals = new Set<string>();

function uniqueLocal(base: string): string {
  let local = base;
  for (let n = 2; usedLocals.has(local); n++) local = `${base}${n}`;
  usedLocals.add(local);
  return local;
}

function color(ctx: Ctx): string {
  return `hsl(${ctx.rng.int(0, 359)}, 70%, 80%)`;
}

/** A user who can log in (credential account + organization membership). */
export function makeUser(
  ctx: Ctx,
  u: { local: string; firstName: string; lastName: string; role: string; createdAt: Date; lastLogin?: Date },
): DemoUser {
  const local = uniqueLocal(u.local);
  const email = emailFor(ctx, local);
  const user = ctx.world.add('user', {
    email,
    name: `${u.firstName} ${u.lastName}`,
    firstName: u.firstName,
    lastName: u.lastName,
    password: ctx.passwordHash,
    color: color(ctx),
    emailVerified: true,
    roleId: ctx.roleIds[u.role],
    organizationId: ctx.orgId,
    onboardingStep: 'completed',
    lastLogin: u.lastLogin ?? null,
    createdAt: u.createdAt,
    updatedAt: u.createdAt,
  });
  ctx.world.add('account', {
    accountId: user.id,
    providerId: 'credential',
    userId: user.id,
    password: ctx.passwordHash,
    createdAt: u.createdAt,
    updatedAt: u.createdAt,
  });
  ctx.world.add('member', {
    organizationId: ctx.orgId,
    userId: user.id,
    role: u.role === 'ORG_ADMIN' ? 'owner' : 'member',
    createdAt: u.createdAt,
  });
  return { id: user.id, email, firstName: u.firstName, lastName: u.lastName, role: u.role };
}

function cedula(ctx: Ctx, minor: boolean): string {
  const province = ctx.rng.weighted([[8, 70], [4, 8], [9, 6], [6, 5], [7, 4], [2, 4], [3, 3]] as const);
  return `${province}-${ctx.rng.int(minor ? 1000 : 300, minor ? 1300 : 990)}-${ctx.rng.int(10, 2400)}`;
}

function phone(ctx: Ctx): string {
  return `6${ctx.rng.digits(3)}-${ctx.rng.digits(4)}`;
}

function recentLogin(ctx: Ctx): Date {
  return new Date(ctx.cutoff.getTime() - ctx.rng.int(1, 72) * 3_600_000);
}

// ── Structure ──────────────────────────────────────────────────────────────────────────────

export function buildStructure(ctx: Ctx): void {
  const w = ctx.world;
  w.add('organization', {
    id: ctx.orgId,
    name: ORGANIZATION.name,
    slug: ORG_SLUG,
    description: ORGANIZATION.description,
    onboardingCompleted: true,
    createdAt: SCHOOL_CREATED,
    updatedAt: SCHOOL_CREATED,
  });
  w.add('school', {
    id: ctx.schoolId,
    organizationId: ctx.orgId,
    slug: SCHOOL.slug,
    name: SCHOOL.name,
    shortName: SCHOOL.shortName,
    logo: '',
    currencyCode: 'USD',
    address: SCHOOL.address,
    city: SCHOOL.city,
    state: SCHOOL.state,
    zip: SCHOOL.zip,
    country: SCHOOL.country,
    email: emailFor(ctx, 'info'),
    phone: SCHOOL.phone,
    website: SCHOOL.website,
    primaryColor: SCHOOL.primaryColor,
    secondaryColor: SCHOOL.secondaryColor,
    tertiaryColor: SCHOOL.tertiaryColor,
    currentYear: SCHOOL.year,
    schoolYearStartMonth: 3,
    timezone: 'America/Panama',
    createdAt: SCHOOL_CREATED,
    updatedAt: SCHOOL_CREATED,
  });

  // The school's own 2026 periods, so the demo never touches the platform's global ones.
  for (const t of TERMS) {
    const p = w.add('period', {
      name: t.name,
      shortName: t.shortName,
      year: SCHOOL.year,
      startDate: at(t.start, '00:00'),
      // 23:59 UTC: the whole school day, and the period still reads as ending on its own date.
      endDate: at(t.end, '18:59'),
      schoolId: ctx.schoolId,
      createdAt: SCHOOL_CREATED,
      updatedAt: SCHOOL_CREATED,
    });
    ctx.periods[t.key] = { id: p.id, start: t.start, end: t.end, name: t.name };
  }

  const metric = w.add('gradeMetric', { ...GRADE_METRIC, createdAt: SCHOOL_CREATED, updatedAt: SCHOOL_CREATED });
  for (const d of DEGREES) {
    const degree = w.add('degree', {
      name: d.name,
      shortName: d.shortName,
      schoolId: ctx.schoolId,
      gradeMetricId: metric.id,
      createdAt: SCHOOL_CREATED,
      updatedAt: SCHOOL_CREATED,
    });
    ctx.degrees[d.key] = degree.id;
  }
  for (const l of LEVELS) {
    const plan = w.add('studyPlan', {
      name: l.name,
      shortName: l.shortName,
      level: l.level,
      degreeId: ctx.degrees[l.degree],
      description: `${l.name} de ${l.degree === 'PRI' ? 'Primaria' : 'Premedia'}`,
      schoolId: ctx.schoolId,
      createdAt: SCHOOL_CREATED,
      updatedAt: SCHOOL_CREATED,
    });
    ctx.studyPlans.set(l.level, plan.id);
  }
  for (const [key, s] of Object.entries(SUBJECTS)) {
    const subject = w.add('subject', {
      organizationId: ctx.orgId,
      name: s.name,
      code: key,
      icon: s.icon,
      area: s.area,
      createdAt: SCHOOL_CREATED,
      updatedAt: SCHOOL_CREATED,
    });
    ctx.subjects.set(key, subject.id);
  }
  HABIT_METRICS.forEach((m, order) => {
    const hm = w.add('habitMetric', { ...m, active: true, order, schoolId: ctx.schoolId, createdAt: SCHOOL_CREATED, updatedAt: SCHOOL_CREATED });
    ctx.habitMetricIds.push(hm.id);
  });
}

// ── Staff and teachers ─────────────────────────────────────────────────────────────────────

export function buildStaff(ctx: Ctx): void {
  ctx.admin = makeUser(ctx, { ...STAFF.admin, createdAt: STAFF_JOINED, lastLogin: recentLogin(ctx) });
  ctx.secretary = makeUser(ctx, { ...STAFF.secretary, createdAt: STAFF_JOINED, lastLogin: recentLogin(ctx) });
  ctx.personas.push(
    { who: `${STAFF.admin.firstName} ${STAFF.admin.lastName} (${STAFF.admin.title})`, email: ctx.admin.email, role: 'ORG_ADMIN', story: 'Ve todo el colegio: panel de inicio, finanzas, avisos, configuración.' },
    { who: `${STAFF.secretary.firstName} ${STAFF.secretary.lastName} (${STAFF.secretary.title})`, email: ctx.secretary.email, role: 'STAFF', story: 'Atiende la bandeja Personal de la escuela: casos abiertos y resueltos.' },
  );

  for (const t of TEACHERS) {
    const user = makeUser(ctx, {
      local: t.local ?? `${slug(t.firstName)}.${slug(t.fatherName)}`,
      firstName: t.firstName,
      lastName: t.fatherName,
      role: 'TEACHER',
      createdAt: TEACHERS_JOINED,
      lastLogin: recentLogin(ctx),
    });
    const since = ctx.rng.int(2004, 2021);
    // Personal details live in the teacher's private record (PPL-003 BR .5). Drawn first, as before the move.
    const personal = {
      documentId: cedula(ctx, false),
      birthDate: at(`${ctx.rng.int(1968, 1995)}-0${ctx.rng.int(1, 9)}-1${ctx.rng.int(0, 9)}`, '12:00'),
      address: `${faker.location.street()}, Panamá`,
      phoneNumber: phone(ctx),
      personalEmail: emailFor(ctx, `personal.${slug(t.firstName)}.${slug(t.fatherName)}`),
    };
    const teacher = ctx.world.add('teacher', {
      firstName: t.firstName,
      middleName: '',
      fatherName: t.fatherName,
      motherName: t.motherName,
      organizationId: ctx.orgId,
      about: `Docente desde ${since}. ${t.homeroom ? 'Consejero(a) de grupo.' : ''}`.trim(),
      teacherSince: since,
      memberSince: TEACHERS_JOINED,
      gender: t.gender,
      userId: user.id,
      officeHours: ctx.rng.pick(['Lunes y miércoles, 12:30–1:15 p. m.', 'Martes 12:30–1:30 p. m.', 'Jueves 12:00–1:00 p. m.']),
      createdAt: TEACHERS_JOINED,
      updatedAt: TEACHERS_JOINED,
    });
    // Nobody shares a birthday until they opt in (BR .6).
    ctx.world.addRaw('teacherPrivate', {
      teacherId: teacher.id,
      ...personal,
      shareBirthday: false,
      createdAt: TEACHERS_JOINED,
      updatedAt: TEACHERS_JOINED,
    });
    for (const [subject] of t.teaches) ctx.world.join('_SubjectToTeacher', ctx.subjects.get(subject)!, teacher.id);
    const demo: DemoTeacher = { id: teacher.id, key: t.key, user, name: `${t.firstName} ${t.fatherName}`, homeroom: t.homeroom };
    ctx.teachers.set(t.key, demo);
    if (t.local && t.story) ctx.personas.push({ who: `Prof. ${demo.name}`, email: user.email, role: 'TEACHER', story: t.story });
  }
}

function teacherFor(ctx: Ctx, subject: SubjectKey, level: number): DemoTeacher {
  const t = TEACHERS.find((t) => t.teaches.some(([s, levels]) => s === subject && levels.includes(level)));
  if (!t) throw new Error(`No teacher for ${subject} ${level}°`);
  return ctx.teachers.get(t.key)!;
}

// ── Groups, courses, weekly schedule ───────────────────────────────────────────────────────

const LOCATIONS: Partial<Record<SubjectKey, string>> = { EF: 'Gimnasio', CIE: 'Laboratorio', TEC: 'Salón de informática', ART: 'Salón de arte' };

export function buildGroupsAndCourses(ctx: Ctx): void {
  const w = ctx.world;
  const created = at('2026-02-18', '10:00');
  for (const l of LEVELS) {
    const homeroom = [...ctx.teachers.values()].find((t) => t.homeroom === l.level);
    if (!homeroom) throw new Error(`No homeroom teacher for ${l.level}°`);
    const g = w.add('classGroup', {
      name: l.group,
      organizationId: ctx.orgId,
      schoolId: ctx.schoolId,
      studyPlanId: ctx.studyPlans.get(l.level)!,
      active: true,
      teacherId: homeroom.id,
      createdAt: created,
      updatedAt: created,
    });
    const group: DemoGroup = { id: g.id, level: l.level, name: l.group, degree: l.degree, studyPlanId: ctx.studyPlans.get(l.level)!, homeroom, logins: l.logins };
    ctx.groups.push(group);

    for (const subject of Object.keys(WEEKLY_LOAD[l.degree]) as SubjectKey[]) {
      const s = SUBJECTS[subject];
      const teacher = teacherFor(ctx, subject, l.level);
      const code = `${subject}${l.level}`;
      const course = w.add('course', {
        name: `${s.name} ${l.shortName}`,
        code,
        shortName: subject,
        color: s.color,
        organizationId: ctx.orgId,
        schoolId: ctx.schoolId,
        subjectId: ctx.subjects.get(subject)!,
        studyPlanId: group.studyPlanId,
        teacherId: teacher.id,
        createdAt: created,
        updatedAt: created,
      });
      const buckets = {} as DemoCourse['buckets'];
      for (const b of BUCKETS) {
        buckets[b.key] = w.add('gradeBucket', { name: b.name, weight: b.weight, courseId: course.id, createdAt: created, updatedAt: created }).id;
      }
      ctx.courses.push({ id: course.id, subject, name: `${s.name} ${l.shortName}`, code, level: l.level, group, teacher, buckets, meetings: new Map() });
    }
  }
  buildSchedule(ctx, created);
}

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const;

/** Greedy timetable with teacher conflicts: a teacher is never in two groups at once. */
function buildSchedule(ctx: Ctx, created: Date): void {
  const busy = new Set<string>();
  const rng = ctx.rng.fork('schedule');
  // Groups sharing the most specialists go first.
  for (const group of ctx.groups) {
    const slotsPerDay = group.degree === 'PRI' ? 5 : 6;
    const courses = ctx.courses.filter((c) => c.group === group);
    const sharedness = (c: DemoCourse) => ctx.courses.filter((o) => o.teacher === c.teacher).length;
    let placed: Array<{ course: DemoCourse; day: string; slot: number }> | null = null;
    for (let attempt = 0; attempt < 200 && !placed; attempt++) {
      const taken = new Set<string>();
      const local = new Set<string>();
      const result: Array<{ course: DemoCourse; day: string; slot: number }> = [];
      const occurrences = courses
        .flatMap((c) => Array.from({ length: WEEKLY_LOAD[group.degree][c.subject]! }, () => c))
        .sort((a, b) => sharedness(b) - sharedness(a) || (rng.chance(0.5) ? 1 : -1));
      let ok = true;
      for (const course of occurrences) {
        const free = rng
          .shuffle(DAYS.flatMap((day) => Array.from({ length: slotsPerDay }, (_, slot) => ({ day, slot }))))
          .filter(({ day, slot }) => !taken.has(`${day}|${slot}`) && !busy.has(`${course.teacher.id}|${day}|${slot}`) && !local.has(`${course.teacher.id}|${day}|${slot}`));
        const meetsOn = new Set(result.filter((r) => r.course === course).map((r) => r.day));
        const choice = free.find((f) => !meetsOn.has(f.day)) ?? free[0];
        if (!choice) {
          ok = false;
          break;
        }
        taken.add(`${choice.day}|${choice.slot}`);
        local.add(`${course.teacher.id}|${choice.day}|${choice.slot}`);
        result.push({ course, ...choice });
      }
      if (ok) placed = result;
    }
    if (!placed) throw new Error(`Could not build a timetable for ${group.name}`);
    for (const p of placed) {
      busy.add(`${p.course.teacher.id}|${p.day}|${p.slot}`);
      const start = SLOTS[p.slot].start;
      const prev = p.course.meetings.get(p.day);
      if (!prev || start < prev) p.course.meetings.set(p.day, start);
      ctx.world.add('classGroupWeeklySchedule', {
        classGroupId: group.id,
        courseId: p.course.id,
        location: LOCATIONS[p.course.subject] ?? `Aula ${group.name}`,
        weekday: p.day,
        startTime: start,
        endTime: SLOTS[p.slot].end,
        createdAt: created,
        updatedAt: created,
      });
    }
  }
}

/** True when the course meets on that calendar day. */
export function meetsOn(course: DemoCourse, day: Day): string | undefined {
  return course.meetings.get(weekday(day));
}

// ── Families and students ──────────────────────────────────────────────────────────────────

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function studentTraits(ctx: Ctx, profile: StudentProfile): Pick<DemoStudent, 'ability' | 'affinity' | 'absenceRate' | 'diligence'> {
  const r = ctx.rng;
  const affinity: DemoStudent['affinity'] = {};
  for (const s of Object.keys(SUBJECTS) as SubjectKey[]) affinity[s] = clamp(r.normal(0, 0.25), -0.6, 0.6);
  switch (profile) {
    case 'honor':
      return { ability: 4.65, affinity: { ...affinity, MAT: 0.15 }, absenceRate: 0.008, diligence: 0.99 };
    case 'mathRecovery':
      return { ability: 3.7, affinity: { ...affinity, MAT: 0 }, absenceRate: 0.02, diligence: 0.97 };
    case 'absent':
      return { ability: 3.3, affinity, absenceRate: 0.15, diligence: 0.68 };
    case 'transfer':
      return { ability: 3.9, affinity, absenceRate: 0.02, diligence: 0.9 };
    default: {
      const ability = clamp(r.normal(3.95, 0.4), 2.8, 4.85);
      return {
        ability,
        affinity,
        absenceRate: r.weighted([[0.01, 40], [0.025, 35], [0.045, 18], [0.07, 7]] as const),
        diligence: clamp(0.7 + (ability - 2.7) * 0.12 + r.normal(0, 0.04), 0.65, 0.99),
      };
    }
  }
}

/** faker's Spanish last names sometimes come in pairs; a person has one of each. */
function surname(): string {
  const taken = new Set(STORY_FAMILIES.flatMap((f) => [f.fatherName, f.motherName]));
  for (;;) {
    const s = faker.person.lastName().split(' ')[0];
    if (!taken.has(s)) return s;
  }
}

export function buildFamilies(ctx: Ctx): void {
  faker.seed(2026);
  const capacity = new Map<number, number>(LEVELS.map((l) => [l.level, l.size]));
  const plans: Array<{
    key: string;
    fatherName: string;
    motherName: string;
    payer: PayerProfile;
    siblingDiscount: boolean;
    story?: string;
    guardians: (typeof STORY_FAMILIES)[number]['guardians'];
    children: (typeof STORY_FAMILIES)[number]['children'];
  }> = [];

  for (const f of STORY_FAMILIES) {
    for (const c of f.children) capacity.set(c.level, capacity.get(c.level)! - 1);
    plans.push({ ...f, siblingDiscount: !!f.siblingDiscount });
  }

  const rng = ctx.rng.fork('families');
  let n = 0;
  while ([...capacity.values()].some((c) => c > 0)) {
    const open = [...capacity.entries()].filter(([, c]) => c > 0).map(([l]) => l);
    const size = Math.min(open.length, rng.weighted([[1, 68], [2, 27], [3, 5]] as const));
    const levels = rng.sample(open, size);
    for (const l of levels) capacity.set(l, capacity.get(l)! - 1);
    const fatherName = surname();
    const motherName = surname();
    const twoGuardians = rng.chance(0.8);
    const primaryMother = rng.chance(0.7);
    const mother = { firstName: faker.person.firstName('female'), fatherName: motherName, motherName: surname(), relationship: 'Madre', gender: 'FEMALE' as const, login: true };
    const father = { firstName: faker.person.firstName('male'), fatherName, motherName: surname(), relationship: 'Padre', gender: 'MALE' as const, login: true };
    const guardians = primaryMother ? [mother, father] : [father, mother];
    if (rng.chance(0.04)) Object.assign(guardians[0], { relationship: 'Abuela', gender: 'FEMALE', firstName: faker.person.firstName('female') });
    if (!twoGuardians) guardians.pop();
    if (guardians[1]) guardians[1].login = rng.chance(0.35);
    plans.push({
      key: `f${++n}`,
      fatherName,
      motherName,
      payer: rng.weighted([['punctual', 62], ['late', 30], ['partial', 5], ['prepays', 3]] as const),
      siblingDiscount: levels.length > 1 && rng.chance(0.7),
      guardians,
      children: levels.map((level) => {
        const gender = rng.chance(0.5) ? ('FEMALE' as const) : ('MALE' as const);
        const sex = gender === 'FEMALE' ? 'female' : 'male';
        return { firstName: faker.person.firstName(sex), middleName: faker.person.firstName(sex), gender, level, profile: 'average' as const };
      }),
    });
  }

  for (const plan of plans) {
    // One household per family: the children share its address and home phone (PPL-002 BR .4).
    const householdAt = at(addDays(plan.children.reduce((min, c) => ((c.joins ?? YEAR_START) < min ? (c.joins ?? YEAR_START) : min), YEAR_START), -14), '09:00');
    const household = ctx.world.add('household', {
      organizationId: ctx.orgId,
      name: `Familia ${plan.fatherName}${plan.motherName ? ` ${plan.motherName}` : ''}`,
      address: `${faker.location.street()}, ${ctx.rng.pick(['San Francisco', 'Betania', 'Bella Vista', 'El Dorado', 'Costa del Este', 'Condado del Rey', 'Pueblo Nuevo', 'Clayton'])}`,
      phone: phone(ctx),
      createdAt: householdAt,
      updatedAt: householdAt,
    });
    const family: DemoFamily = { key: plan.key, surname: plan.fatherName, payer: plan.payer, siblingDiscount: plan.siblingDiscount, guardians: [], children: [], story: plan.story, householdId: household.id as string };
    ctx.families.push(family);
    const isStory = !!plan.story;

    for (const c of plan.children.sort((a, b) => b.level - a.level)) {
      const group = ctx.groups.find((g) => g.level === c.level)!;
      const joins = c.joins ?? YEAR_START;
      const enrolledAt = at(addDays(joins, -ctx.rng.int(7, 21)), `${ctx.rng.int(8, 15)}:${ctx.rng.pick(['05', '20', '35', '50'])}`);
      const user = group.logins
        ? makeUser(ctx, {
            local: c.local ?? `${slug(c.firstName)}.${slug(plan.fatherName)}`,
            firstName: c.firstName,
            lastName: plan.fatherName,
            role: 'STUDENT',
            createdAt: enrolledAt,
            lastLogin: ctx.rng.chance(0.8) ? recentLogin(ctx) : undefined,
          })
        : undefined;
      const s = ctx.world.add('student', {
        // The demo writes rows directly, so the code follows the creation order and year as the migration backfill does.
        studentCode: formatStudentCode(enrolledAt.getFullYear(), ctx.students.length + 1),
        firstName: c.firstName,
        middleName: c.middleName,
        fatherName: plan.fatherName,
        motherName: plan.motherName,
        documentId: cedula(ctx, true),
        organizationId: ctx.orgId,
        schoolId: ctx.schoolId,
        classGroupId: group.id,
        birthDate: at(`${2026 - 6 - c.level}-${String(ctx.rng.int(1, 12)).padStart(2, '0')}-${String(ctx.rng.int(1, 28)).padStart(2, '0')}`, '12:00'),
        gender: c.gender,
        householdId: household.id,
        phone: null,
        enrollmentStatus: 'ACTIVE',
        userId: user?.id ?? null,
        createdAt: enrolledAt,
        updatedAt: enrolledAt,
      });
      // The structured health record (PPL-002 FR .11): a blood type for all, and a classroom alert for about one in six.
      const health = ctx.world.add('studentHealth', {
        studentId: s.id,
        bloodType: ctx.rng.pick(['O+', 'O+', 'A+', 'B+', 'O-', 'AB+']),
        createdAt: enrolledAt,
        updatedAt: enrolledAt,
      });
      if (ctx.rng.chance(1 / 6)) {
        const [kind, name, severity] = ctx.rng.pick([
          ['ALLERGY', 'Maní', 'SEVERA'],
          ['ALLERGY', 'Penicilina', 'MODERADA'],
          ['CONDITION', 'Asma', 'LEVE'],
        ] as const);
        ctx.world.add('studentHealthItem', {
          healthId: health.id,
          kind,
          name,
          severity,
          showInClassroom: true,
          position: 0,
          createdAt: enrolledAt,
          updatedAt: enrolledAt,
        });
      }
      const student: DemoStudent = {
        id: s.id,
        firstName: c.firstName,
        fatherName: plan.fatherName,
        name: `${c.firstName} ${plan.fatherName}`,
        level: c.level,
        group,
        user,
        family,
        profile: c.profile,
        joins,
        createdAt: enrolledAt,
        ...studentTraits(ctx, c.profile),
      };
      family.children.push(student);
      ctx.students.push(student);
      if (c.local && user) {
        ctx.personas.push({ who: `${student.name} (${group.name})`, email: user.email, role: 'STUDENT', story: c.story ?? plan.story ?? '' });
      }

      ctx.world.add('studentClassGroupHistory', {
        studentId: s.id,
        classGroupId: group.id,
        schoolId: ctx.schoolId,
        organizationId: ctx.orgId,
        startedAt: at(joins, '07:00'),
        reason: c.joins ? 'Traslado' : 'Matrícula 2026',
        createdById: ctx.secretary.id,
        createdAt: enrolledAt,
      });
      for (const course of ctx.courses.filter((co) => co.group === group)) {
        ctx.world.add('courseEnrollment', { courseId: course.id, studentId: s.id, source: 'PLAN', createdAt: enrolledAt, updatedAt: enrolledAt });
      }
    }

    const firstEnrolled = family.children.reduce((min, c) => (c.createdAt < min ? c.createdAt : min), family.children[0].createdAt);
    for (const [guardianIndex, g] of plan.guardians.entries()) {
      const user = g.login
        ? makeUser(ctx, {
            local: g.local ?? `${slug(g.firstName)}.${slug(g.fatherName)}`,
            firstName: g.firstName,
            lastName: g.fatherName,
            role: 'PARENT',
            createdAt: firstEnrolled,
            lastLogin: ctx.rng.chance(0.85) ? recentLogin(ctx) : undefined,
          })
        : undefined;
      const parent = ctx.world.add('parent', {
        firstName: g.firstName,
        middleName: '',
        fatherName: g.fatherName,
        motherName: g.motherName,
        documentId: cedula(ctx, false),
        phone: phone(ctx),
        email: user?.email ?? emailFor(ctx, uniqueLocal(`${slug(g.firstName)}.${slug(g.fatherName)}`)),
        relationship: g.relationship,
        occupation: ctx.rng.pick(['Contador(a)', 'Ingeniero(a)', 'Comerciante', 'Docente', 'Abogado(a)', 'Enfermero(a)', 'Administrador(a)', 'Independiente']),
        organizationId: ctx.orgId,
        householdId: household.id,
        userId: user?.id ?? null,
        createdAt: firstEnrolled,
        updatedAt: firstEnrolled,
      });
      const guardian: DemoGuardian = { id: parent.id, name: `${g.firstName} ${g.fatherName}`, firstName: g.firstName, user };
      family.guardians.push(guardian);
      for (const child of family.children) ctx.world.join('_ParentToStudent', parent.id, child.id);
      // The first guardians are the students' emergency contacts, in this order (PPL-002 FR .10).
      if (guardianIndex < 2) {
        for (const child of family.children) {
          ctx.world.add('emergencyContact', {
            studentId: child.id,
            name: guardian.name,
            relationship: g.relationship,
            phone: parent.phone,
            priority: guardianIndex + 1,
            createdAt: firstEnrolled,
            updatedAt: firstEnrolled,
          });
        }
      }
      if (g.local && user && isStory) {
        ctx.personas.push({ who: `${guardian.name} (${g.relationship.toLowerCase()})`, email: user.email, role: 'PARENT', story: plan.story ?? '' });
      }
    }
  }
}

/** Students of a group active on a day (transfers count from their first day). */
export function activeStudents(ctx: Ctx, group: DemoGroup, day: Day): DemoStudent[] {
  return ctx.students.filter((s) => s.group === group && s.joins <= day);
}

export { YEAR_START };
