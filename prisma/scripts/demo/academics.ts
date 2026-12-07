/**
 * Layer 3: the academic year, day by day — attendance, assignments and hand-ins, grade columns,
 * quizzes, habit evaluations, and the notifications they trigger.
 */
import { addDays, addMinutes, at, daysBetween, localTime, termDays, type Day } from './calendar';
import type { Ctx } from './context';
import { APRECIACION_TITLES, ASSIGNMENT_KINDS, GRADE_METRIC, QUIZ_BANK, TERMS, TOPICS, type SubjectKey, type TermKey } from './fixtures';
import { activeStudents, meetsOn, slug } from './school';
import type { DemoCourse, DemoStudent } from './world';

type DayStatus = 'ABSENT' | 'SICK_LEAVE' | 'EXCUSED' | 'LATE';

/** Per student, the days they were not simply present. */
export type AttendanceLog = Map<string, Map<Day, DayStatus>>;

export interface DemoAssignment {
  id: string;
  course: DemoCourse;
  title: string;
  due: Date;
  dueDay: Day;
  createdAt: Date;
  requireSubmission: boolean;
  type: string;
  channelId: string;
  /** Students who handed it in, for the Q&A threads. */
  submitters: DemoStudent[];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const MATH_RECOVERY: Record<TermKey, number> = { T1: 2.6, T2: 3.3, T3: 3.95 };
const LOW_GRADE_TITLE = 'Nota bajo la nota mínima';

function score(ctx: Ctx, s: DemoStudent, subject: SubjectKey, term: TermKey, exam: boolean): number {
  let base = s.ability + (s.affinity[subject] ?? 0);
  if (s.profile === 'mathRecovery' && subject === 'MAT') base = MATH_RECOVERY[term];
  if (exam) base -= 0.15;
  return round1(clamp(ctx.rng.normal(base, s.profile === 'honor' ? 0.25 : 0.45), GRADE_METRIC.minimum, GRADE_METRIC.maximum));
}

/** Instants before the cutoff happened; later ones have not. */
const happened = (ctx: Ctx, d: Date) => d <= ctx.cutoff;

// ── Attendance ─────────────────────────────────────────────────────────────────────────────

export function buildAttendance(ctx: Ctx): AttendanceLog {
  const log: AttendanceLog = new Map();
  const rng = ctx.rng.fork('attendance');
  const allDays = TERMS.flatMap((t) => termDays(t)).filter((d) => d <= ctx.cutoffDay);

  for (const s of ctx.students) {
    const days = new Map<Day, DayStatus>();
    let sickLeft = 0;
    for (const day of allDays) {
      if (day < s.joins) continue;
      const story = s.profile === 'absent' && day >= '2026-10-26' && day <= '2026-11-27' ? 1.8 : 1;
      if (sickLeft > 0) {
        days.set(day, 'SICK_LEAVE');
        sickLeft--;
      } else if (rng.chance(0.005 * (s.profile === 'absent' ? 2.5 : 1))) {
        days.set(day, 'SICK_LEAVE');
        sickLeft = rng.int(0, 2);
      } else if (rng.chance(s.absenceRate * story)) {
        days.set(day, 'ABSENT');
      } else if (rng.chance(0.003)) {
        days.set(day, 'EXCUSED');
      } else if (rng.chance(s.profile === 'absent' ? 0.06 : 0.025)) {
        days.set(day, 'LATE');
      }
    }
    log.set(s.id, days);
  }

  const nowTime = localTime(ctx.cutoff);
  for (const group of ctx.groups) {
    const courses = ctx.courses.filter((c) => c.group === group);
    for (const day of allDays) {
      const meetings = courses.map((c) => ({ c, start: meetsOn(c, day) })).filter((m): m is { c: DemoCourse; start: string } => !!m.start);
      if (!meetings.length) continue;
      const firstStart = meetings.reduce((min, m) => (m.start < min ? m.start : min), meetings[0].start);
      const students = activeStudents(ctx, group, day);
      for (const { c, start } of meetings) {
        if (day === ctx.cutoffDay && start > nowTime) continue; // later today: not taken yet
        if (rng.chance(0.012)) continue; // the teacher forgot
        const takenAt = addMinutes(at(day, start), rng.int(3, 25));
        if (!happened(ctx, takenAt)) continue;
        const session = ctx.world.add('attendanceSession', {
          date: new Date(`${day}T00:00:00.000Z`),
          courseId: c.id,
          classGroupId: group.id,
          teacherId: c.teacher.id,
          organizationId: ctx.orgId,
          createdAt: takenAt,
          updatedAt: takenAt,
        });
        for (const s of students) {
          const st = log.get(s.id)!.get(day);
          const status = st === 'LATE' ? (start === firstStart ? 'LATE' : 'PRESENT') : (st ?? 'PRESENT');
          ctx.world.add('attendanceRecord', {
            attendanceSessionId: session.id,
            studentId: s.id,
            status,
            comment: status === 'SICK_LEAVE' && rng.chance(0.5) ? 'Presentó excusa médica' : null,
            createdAt: takenAt,
            updatedAt: takenAt,
          });
        }
      }
    }
  }
  return log;
}

// ── Assignments, hand-ins and grades ───────────────────────────────────────────────────────

interface GradeColumn {
  course: DemoCourse;
  term: TermKey;
  bucket: 'DIARIO' | 'APRECIACION' | 'EXAMEN';
  title: string;
  date: Date;
  day: Day;
  exam: boolean;
  assignment?: { id: string; requireSubmission: boolean; handIns: Map<string, 'ON_TIME' | 'LATE'> };
}

export function buildCoursework(ctx: Ctx, attendance: AttendanceLog): DemoAssignment[] {
  const rng = ctx.rng.fork('coursework');
  const assignments: DemoAssignment[] = [];
  const columns: GradeColumn[] = [];
  const topicIndex = new Map<string, number>();

  const nextTopic = (c: DemoCourse) => {
    const list = TOPICS[c.subject];
    const i = topicIndex.get(c.id) ?? c.level;
    topicIndex.set(c.id, i + 1);
    return list[i % list.length];
  };

  for (const term of TERMS) {
    for (const course of ctx.courses) {
      const days = termDays(term).filter((d) => meetsOn(course, d));
      if (!days.length) continue;
      const weeks = new Map<number, Day[]>();
      for (const d of days) {
        const w = Math.floor(daysBetween(term.start, d) / 7);
        weeks.set(w, [...(weeks.get(w) ?? []), d]);
      }
      const weekNumbers = [...weeks.keys()].sort((a, b) => a - b);
      const lastWeek = weekNumbers[weekNumbers.length - 1];
      const midWeek = weekNumbers[Math.floor(weekNumbers.length / 2)];
      const core = isCore(course.subject);
      let homeworkN = 0;

      for (const w of weekNumbers) {
        const weekDays = weeks.get(w)!;
        const dueDay = weekDays[weekDays.length - 1];
        if (w === lastWeek) {
          columns.push(makeExam(ctx, course, term.key, dueDay, core ? 'Examen trimestral' : 'Evaluación trimestral', 'EXAMEN', assignments));
          continue;
        }
        if (core && w === midWeek) {
          columns.push(makeExam(ctx, course, term.key, weekDays[0], 'Prueba parcial', 'APRECIACION', assignments));
        }
        if (w === weekNumbers[0]) continue; // first week: diagnosis, no homework
        if (!core && w % 3 !== 1) continue;
        homeworkN++;
        const kind = homeworkN % 6 === 0 ? ASSIGNMENT_KINDS[2] : homeworkN % 4 === 0 ? ASSIGNMENT_KINDS[1] : ASSIGNMENT_KINDS[0];
        const topic = nextTopic(course);
        const a = makeAssignment(ctx, course, {
          title: kind.title(topic, homeworkN),
          details: kind.details(topic),
          type: kind.type,
          dueDay,
          requireSubmission: course.group.logins && rng.chance(0.75),
        });
        if (!a) continue;
        assignments.push(a);
        const handIns = handInsFor(ctx, a, attendance);
        columns.push({ course, term: term.key, bucket: 'DIARIO', title: a.title, date: a.due, day: dueDay, exam: false, assignment: { id: a.id, requireSubmission: a.requireSubmission, handIns } });
      }

      // Apreciación columns without an assignment.
      const aprDays = [weekNumbers[Math.floor(weekNumbers.length / 3)], weekNumbers[weekNumbers.length - 2]].map((w) => weeks.get(w)![0]);
      aprDays.forEach((d, i) => {
        const title = APRECIACION_TITLES[(i + course.level) % APRECIACION_TITLES.length];
        columns.push({ course, term: term.key, bucket: 'APRECIACION', title, date: at(d, meetsOn(course, d)!), day: d, exam: false });
      });
    }
  }

  writeGrades(ctx, columns, attendance);
  numberAssignments(ctx);
  return assignments;
}

/**
 * ACA-003: keys `{PREFIX}-{n}` per school and course code, in creation order (as the migration
 * backfill does), and the sequence rows that continue from there.
 */
function numberAssignments(ctx: Ctx): void {
  const w = ctx.world;
  const codes = new Map(ctx.courses.map((c) => [c.id, c.code]));
  const rows = [...w.rows.get('assignment')!].sort(
    (a, b) => (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime() || String(a.id).localeCompare(String(b.id)),
  );
  const last = new Map<string, number>();
  for (const row of rows) {
    const prefix = (codes.get(row.courseId as string) ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'T';
    const n = (last.get(prefix) ?? 0) + 1;
    last.set(prefix, n);
    row.key = `${prefix}-${n}`;
    row.keyNumber = n;
  }
  for (const [prefix, n] of last) w.addRaw('assignmentKeySequence', { schoolId: ctx.schoolId, prefix, last: n });
}

function isCore(subject: SubjectKey): boolean {
  return ['ESP', 'MAT', 'CN', 'CS', 'ING', 'CIE', 'SOC'].includes(subject);
}

function makeExam(ctx: Ctx, course: DemoCourse, term: TermKey, day: Day, title: string, bucket: 'APRECIACION' | 'EXAMEN', out: DemoAssignment[]): GradeColumn {
  const a = makeAssignment(ctx, course, {
    title: `${title} — ${course.name}`,
    details: `${title} de ${course.name}. Estudiar los temas vistos en el trimestre.`,
    type: 'EXAM',
    dueDay: day,
    requireSubmission: false,
  });
  if (a) out.push(a);
  const date = at(day, meetsOn(course, day)!);
  return {
    course,
    term,
    bucket,
    title: a?.title ?? `${title} — ${course.name}`,
    date,
    day,
    exam: true,
    assignment: a ? { id: a.id, requireSubmission: false, handIns: new Map() } : undefined,
  };
}

function makeAssignment(
  ctx: Ctx,
  course: DemoCourse,
  a: { title: string; details: string; type: string; dueDay: Day; requireSubmission: boolean },
): DemoAssignment | null {
  const rng = ctx.rng;
  const due = at(a.dueDay, meetsOn(course, a.dueDay)!);
  const createdAt = at(addDays(a.dueDay, -rng.int(4, 8)), `${rng.int(13, 20)}:${rng.pick(['05', '18', '32', '47'])}`);
  if (!happened(ctx, createdAt)) return null; // not announced yet
  const w = ctx.world;
  const assignment = w.add('assignment', {
    title: a.title,
    details: a.details,
    type: a.type,
    schoolId: ctx.schoolId,
    courseId: course.id,
    date: due,
    requireSubmission: a.requireSubmission,
    teacherId: course.teacher.id,
    createdAt,
    updatedAt: createdAt,
  });
  w.add('assignmentDate', { date: due, assignmentId: assignment.id, classGroupId: course.group.id });
  // Every assignment gets its Q&A channel and pinned post (COM-003 FR .17, assignment-channels.service.ts).
  const channel = w.add('channel', {
    organizationId: ctx.orgId,
    scope: 'ASSIGNMENT',
    schoolId: ctx.schoolId,
    courseId: course.id,
    assignmentId: assignment.id,
    closesAt: addMinutes(due, 3 * 24 * 60),
    name: a.title,
    description: '',
    audienceStudents: true,
    audienceParents: false,
    studentsCanReply: true,
    parentsCanReply: false,
    replyVisibility: 'PUBLIC',
    createdById: course.teacher.user.id,
    createdAt,
    updatedAt: createdAt,
  });
  w.add('channelPost', {
    channelId: channel.id,
    authorId: course.teacher.user.id,
    body: `Preguntas sobre «${a.title}». Pregunten aquí; todos ven las respuestas.`,
    pinned: true,
    createdAt,
  });
  return {
    id: assignment.id,
    course,
    title: a.title,
    due,
    dueDay: a.dueDay,
    createdAt,
    requireSubmission: a.requireSubmission,
    type: a.type,
    channelId: channel.id,
    submitters: [],
  };
}

function handInsFor(ctx: Ctx, a: DemoAssignment, attendance: AttendanceLog): Map<string, 'ON_TIME' | 'LATE'> {
  const out = new Map<string, 'ON_TIME' | 'LATE'>();
  if (!a.requireSubmission) return out;
  const rng = ctx.rng;
  for (const s of activeStudents(ctx, a.course.group, a.dueDay)) {
    if (!s.user) continue;
    const sick = attendance.get(s.id)?.get(a.dueDay) === 'SICK_LEAVE';
    const onTime = rng.chance(sick ? s.diligence * 0.6 : s.diligence);
    const late = !onTime && rng.chance(0.6);
    if (!onTime && !late) continue;
    const submittedAt = onTime
      ? addMinutes(a.due, -rng.int(30, 60 * 40))
      : addMinutes(a.due, rng.int(60 * 12, 60 * 24 * 3));
    if (!happened(ctx, submittedAt)) continue;
    out.set(s.id, onTime ? 'ON_TIME' : 'LATE');
    a.submitters.push(s);
    // Reviewed a few days after the deadline (or after a late hand-in), unless that is still ahead.
    const reviewAt = addMinutes(submittedAt > a.due ? submittedAt : a.due, rng.int(60 * 24 * 1, 60 * 24 * 6));
    const placeholder = rng.pick(ctx.placeholderFiles);
    const ext = placeholder.name.split('.').pop();
    const file = ctx.world.add('file', {
      organizationId: ctx.orgId,
      ownerId: s.user.id,
      name: `${slug(a.title).slice(0, 40)}-${slug(s.firstName)}.${ext}`,
      mimeType: placeholder.mimeType,
      size: placeholder.size,
      storageKey: placeholder.key,
      createdAt: submittedAt,
      updatedAt: submittedAt,
    });
    ctx.world.add('assignmentSubmission', {
      assignmentId: a.id,
      studentId: s.id,
      fileId: file.id,
      submittedAt,
      reviewedAt: happened(ctx, reviewAt) ? reviewAt : null,
      updatedAt: submittedAt,
    });
  }
  return out;
}

function writeGrades(ctx: Ctx, columns: GradeColumn[], attendance: AttendanceLog): void {
  const rng = ctx.rng.fork('grades');
  const w = ctx.world;
  const recentWindow = 10 * 24 * 3_600_000;

  for (const col of columns) {
    if (!happened(ctx, col.date)) continue; // not given yet
    const gradedAt = addMinutes(col.date, rng.int(60 * 24 * 2, 60 * 24 * 7));
    const done = happened(ctx, gradedAt);
    const published = done && (ctx.cutoff.getTime() - gradedAt.getTime() > recentWindow || rng.chance(0.55));
    const teacherUser = col.course.teacher.user.id;
    const grade = w.add('grade', {
      title: col.title,
      courseId: col.course.id,
      bucketId: col.course.buckets[col.bucket],
      periodId: ctx.periods[col.term].id,
      date: col.date,
      published,
      publishedAt: published ? gradedAt : null,
      publishedById: published ? teacherUser : null,
      assignmentId: col.assignment?.id ?? null,
      createdAt: col.date,
      updatedAt: done ? gradedAt : col.date,
    });
    // Not graded yet: some cells filled, the column stays unpublished.
    const fill = done ? 1 : rng.float(0, 0.7);
    for (const s of activeStudents(ctx, col.course.group, col.day)) {
      if (!rng.chance(fill)) continue;
      const dayStatus = attendance.get(s.id)?.get(col.day);
      const missedExam = col.exam && (dayStatus === 'SICK_LEAVE' || dayStatus === 'EXCUSED');
      let value: number | null = score(ctx, s, col.course.subject, col.term, col.exam);
      let excused = false;
      if (missedExam) {
        value = null;
        excused = true;
      } else if (col.assignment?.requireSubmission) {
        const handIn = col.assignment.handIns.get(s.id);
        if (!handIn) value = 1;
        else if (handIn === 'LATE') value = Math.max(1, round1(value - 0.5));
      }
      const at_ = done ? gradedAt : addMinutes(col.date, rng.int(60, 60 * 24));
      w.add('studentGrade', {
        gradeId: grade.id,
        studentId: s.id,
        score: value,
        excused,
        createdAt: at_ > ctx.cutoff ? ctx.cutoff : at_,
        updatedAt: at_ > ctx.cutoff ? ctx.cutoff : at_,
      });
      lowGradeAlert(ctx, { gradeId: grade.id, published, publishedAt: gradedAt, title: col.title, course: col.course, student: s, value });
    }
    if (!done) unpublished.add(col.course.teacher.id);
  }
}

const unpublished = new Set<string>();

/** grades/homeroom-alerts.ts: the homeroom teacher hears about published scores under the pass mark. */
function lowGradeAlert(
  ctx: Ctx,
  g: { gradeId: string; published: boolean; publishedAt: Date; title: string; course: DemoCourse; student: DemoStudent; value: number | null },
): void {
  if (!g.published || g.value === null || g.value >= GRADE_METRIC.minimumApproval) return;
  const homeroom = g.student.group.homeroom.user.id;
  if (homeroom === g.course.teacher.user.id) return;
  if (ctx.cutoff.getTime() - g.publishedAt.getTime() > 14 * 24 * 3_600_000) return; // keep the bell recent
  ctx.world.add('notification', {
    recipientId: homeroom,
    type: 'LOW_GRADE_HOMEROOM',
    title: LOW_GRADE_TITLE,
    message: `${g.student.name} (${g.student.group.name}) obtuvo ${g.value.toFixed(1)} en «${g.title}» de ${g.course.name}. Nota mínima: ${GRADE_METRIC.minimumApproval.toFixed(1)}.`,
    read: ctx.cutoff.getTime() - g.publishedAt.getTime() > 5 * 24 * 3_600_000,
    relatedId: `${g.gradeId}:${g.student.id}`,
    createdAt: g.publishedAt,
  });
}

/** grades/unpublished-grades-reminder.service.ts, once, the morning of the cutoff. */
export function buildReminders(ctx: Ctx): void {
  const sentAt = at(ctx.cutoffDay, '06:00');
  if (!happened(ctx, sentAt)) return;
  for (const teacher of ctx.teachers.values()) {
    if (!unpublished.has(teacher.id)) continue;
    const count = ctx.world.rows
      .get('grade')!
      .filter((g) => !g.published && ctx.courses.find((c) => c.id === g.courseId)?.teacher === teacher);
    const byCourse = new Map<string, number>();
    for (const g of count) {
      const name = ctx.courses.find((c) => c.id === g.courseId)!.name;
      byCourse.set(name, (byCourse.get(name) ?? 0) + 1);
    }
    ctx.world.add('notification', {
      recipientId: teacher.user.id,
      type: 'UNPUBLISHED_GRADES_REMINDER',
      title: 'Calificaciones sin publicar',
      message: `Tienes ${count.length} calificación(es) sin publicar: ${[...byCourse].map(([n, c]) => `${n} (${c})`).join(', ')}. Publica para que los estudiantes las vean.`,
      read: false,
      createdAt: sentAt,
    });
  }
}

// ── Quizzes ────────────────────────────────────────────────────────────────────────────────

export function buildQuizzes(ctx: Ctx): void {
  const rng = ctx.rng.fork('quizzes');
  const w = ctx.world;
  for (const course of ctx.courses.filter((c) => c.group.degree === 'PRE' && QUIZ_BANK[c.subject])) {
    const bank = QUIZ_BANK[course.subject]!;
    let n = 0;
    for (const term of TERMS) {
      const days = termDays(term).filter((d) => meetsOn(course, d));
      for (const at_ of [0.25, 0.65]) {
        const day = days[Math.floor(days.length * at_)];
        const start = at(day, '07:00');
        const createdAt = addMinutes(start, -rng.int(60 * 24, 60 * 24 * 4));
        if (!happened(ctx, createdAt)) continue;
        n++;
        const quiz = w.add('quiz', {
          title: `Quiz ${n}: ${TOPICS[course.subject][(n + course.level) % TOPICS[course.subject].length]}`,
          details: 'Quiz en línea de 5 preguntas. Tienes hasta el cierre para responderlo una vez.',
          organizationId: ctx.orgId,
          courseId: course.id,
          teacherId: course.teacher.id,
          createdAt,
          updatedAt: createdAt,
        });
        const questions = rng.sample(bank, 5).map((q) => {
          const question = w.add('quizQuestion', { question: q.q, quizId: quiz.id, value: 1, type: q.options.length === 2 ? 'TRUE_FALSE' : 'SINGLE_CHOICE', timeLimit: null });
          const options = q.options.map((o, i) => w.add('quizQuestionOption', { option: o, questionId: question.id, isCorrect: i === q.correct }));
          return { id: question.id, options, correct: q.correct };
        });
        const due = at(addDays(day, 2), '23:59');
        w.add('quizSchedule', { quizId: quiz.id, classGroupId: course.group.id, startDate: start, dueDate: due, published: true, createdAt, updatedAt: createdAt });

        for (const s of activeStudents(ctx, course.group, day)) {
          if (!s.user || !rng.chance(0.92)) continue;
          const doneAt = addMinutes(start, rng.int(60 * 6, 60 * 60));
          if (!happened(ctx, doneAt)) continue;
          const pCorrect = clamp(0.15 + ((s.ability + (s.affinity[course.subject] ?? 0) - 1) / 4) * 0.85, 0.2, 0.97);
          const answers = questions.map((q) => {
            const right = rng.chance(s.profile === 'mathRecovery' && course.subject === 'MAT' ? pCorrect - 0.15 : pCorrect);
            const chosen = right ? q.options[q.correct] : rng.pick(q.options.filter((_, i) => i !== q.correct));
            return { q, chosen, right };
          });
          const total = answers.filter((a) => a.right).length;
          const sub = w.add('quizSubmission', { quizId: quiz.id, studentId: s.id, classGroupId: course.group.id, score: total, createdAt: doneAt, updatedAt: doneAt });
          for (const a of answers) {
            const sq = w.add('quizSubmissionQuestion', {
              quizSubmissionId: sub.id,
              quizQuestionId: a.q.id,
              answer: String(a.chosen.option),
              isCorrect: a.right,
              score: a.right ? 1 : 0,
            });
            w.join('_QuizQuestionOptionToQuizSubmissionQuestion', a.chosen.id, sq.id);
          }
        }
      }
    }
  }
}

// ── Habit evaluations ──────────────────────────────────────────────────────────────────────

export function buildHabits(ctx: Ctx): void {
  const rng = ctx.rng.fork('habits');
  for (const term of TERMS) {
    const closed = term.end <= ctx.cutoffDay;
    const closing = !closed && daysBetween(ctx.cutoffDay, term.end) <= 14 && term.start <= ctx.cutoffDay;
    if (!closed && !closing) continue;
    const createdAt = at(addDays(term.end, closed ? -2 : -14), '13:30');
    const writtenAt = closed ? createdAt : ctx.cutoff < createdAt ? ctx.cutoff : createdAt;
    for (const group of ctx.groups) {
      const students = activeStudents(ctx, group, term.end);
      ctx.habitMetricIds.forEach((metricId, mi) => {
        const ev = ctx.world.add('habitEvaluation', {
          habitMetricId: metricId,
          classGroupId: group.id,
          periodId: ctx.periods[term.key].id,
          teacherId: group.homeroom.id,
          organizationId: ctx.orgId,
          published: closed,
          createdAt: writtenAt,
          updatedAt: closed ? addMinutes(createdAt, 60 * 24 * 3) : writtenAt,
        });
        for (const s of students) {
          if (!closed && rng.chance(0.3)) continue; // still being filled in
          const punctuality = mi === 0 ? s.absenceRate * 6 : 0;
          const quality = s.ability / 5 + s.diligence / 3 - punctuality - (s.joins > term.start ? 0.05 : 0);
          const value = rng.weighted([
            ['S', Math.max(0.05, quality * 0.9)],
            ['R', 0.22],
            ['X', Math.max(0.01, 0.35 - quality * 0.35)],
          ] as const);
          ctx.world.add('studentHabitEvaluation', {
            habitEvaluationId: ev.id,
            studentId: s.id,
            value,
            comments: value === 'X' ? 'Conversar con el acudiente.' : null,
            createdAt: writtenAt,
            updatedAt: writtenAt,
          });
        }
      });
    }
  }
}
