import type { Language } from '@/auth';
import { CommPerson, SCHOOL_STAFF, SCHOOL_STAFF_NAME } from '@/shared';
import { ACTIVE_ENROLLMENT } from '../courses/course-roster';
import { PrismaService } from '../prisma.service';

/** COM-006 BR .5: a label is plain text of at most this many characters. */
export const LABEL_MAX = 80;

/** LOC-001-S12: what the API writes around the entered names, in the reader's language. */
const LABEL_TEXTS: Record<Language, { homeroom: (group: string) => string; guardian: string; schoolStaff: string }> = {
  es: { homeroom: (group) => `Consejero/a de ${group}`, guardian: 'Acudiente', schoolStaff: SCHOOL_STAFF_NAME },
  en: { homeroom: (group) => `Homeroom teacher of ${group}`, guardian: 'Guardian', schoolStaff: 'School staff' },
};

/** COM-004 BR .14: who a parent sees instead of any handler. The id is the same in every language. */
export function schoolStaffPerson(language: Language): CommPerson {
  return { ...SCHOOL_STAFF, name: LABEL_TEXTS[language].schoolStaff };
}

/** Cuts the text to `max` characters, ending in "…" when it was longer. */
export function clipLabel(text: string, max = LABEL_MAX): string {
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/**
 * COM-006 BR .5: what a parent sees under a teacher's name: "Consejero/a de {grupo}" first when the
 * teacher is the child's homeroom teacher, then the courses the teacher teaches the child.
 */
export function teacherLabel(homeroomOf: string | null, courses: readonly string[], language: Language): string | null {
  const parts = [...(homeroomOf ? [LABEL_TEXTS[language].homeroom(homeroomOf)] : []), ...courses];
  return parts.length ? clipLabel(parts.join(', ')) : null;
}

/** COM-006 BR .5: what staff see under a parent's name. The school is cut first so the prefix always shows. */
export function guardianLabel(school: string | null | undefined, language: Language): string {
  const prefix = LABEL_TEXTS[language].guardian;
  return school ? clipLabel(`${prefix} · ${school}`) : prefix;
}

export interface TeacherPair {
  teacherUserId: string;
  organizationId: string;
  studentId: string;
  /** The student's class group, with its homeroom teacher (`ClassGroup.teacherId`). */
  group: { name: string; teacherId: string | null } | null;
}

/**
 * COM-006 BR .5: the labels of many (teacher, student) pairs in two queries, however many pairs.
 * Unlike `DirectService.teachers`, a teacher who stopped accepting parent messages still has a label:
 * the conversation exists. Keyed by `pairKey`.
 */
export async function teacherLabels(
  prisma: PrismaService,
  pairs: readonly TeacherPair[],
  language: Language,
): Promise<Map<string, string | null>> {
  const labels = new Map<string, string | null>();
  if (!pairs.length) return labels;
  const teachers = await prisma.teacher.findMany({
    where: { userId: { in: [...new Set(pairs.map((p) => p.teacherUserId))] }, organizationId: { in: [...new Set(pairs.map((p) => p.organizationId))] } },
    select: { id: true, userId: true, organizationId: true },
  });
  const teacherId = new Map(teachers.map((t) => [`${t.organizationId}:${t.userId}`, t.id]));
  const studentIds = [...new Set(pairs.map((p) => p.studentId))];
  const courses = teachers.length
    ? await prisma.course.findMany({
        where: {
          teacherId: { in: teachers.map((t) => t.id) },
          enrollments: { some: { ...ACTIVE_ENROLLMENT, studentId: { in: studentIds } } },
        },
        orderBy: { name: 'asc' },
        select: { name: true, teacherId: true, enrollments: { where: { ...ACTIVE_ENROLLMENT, studentId: { in: studentIds } }, select: { studentId: true } } },
      })
    : [];
  for (const p of pairs) {
    const id = teacherId.get(`${p.organizationId}:${p.teacherUserId}`);
    const taught = id ? courses.filter((c) => c.teacherId === id && c.enrollments.some((e) => e.studentId === p.studentId)).map((c) => c.name) : [];
    const homeroom = id && p.group?.teacherId === id ? p.group.name : null;
    labels.set(pairKey(p), teacherLabel(homeroom, taught, language));
  }
  return labels;
}

export const pairKey = (p: Pick<TeacherPair, 'teacherUserId' | 'organizationId' | 'studentId'>) =>
  `${p.organizationId}:${p.teacherUserId}:${p.studentId}`;
