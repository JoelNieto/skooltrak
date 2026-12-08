import { DEFAULT_ROLE_PERMISSIONS, Perm } from '@/auth';
import type { AuthUserContext } from '@/auth';
import { isSelectableTeacherRole, missingPermissions, RoleCaller } from './teacher-form-rules';
import type { TeacherRow, TeacherSections } from './teacher-profile';

/**
 * What the teacher profile page shows beyond the sections (PPL-003-S02 FR .1, .4, .7): the header actions,
 * the course rows and the role summary. The server decides all three; the page renders them and derives no role.
 */

export type TeacherActionId = 'edit' | 'edit-own' | 'message' | 'preview-family';

/** A header button: an in-app route. The first action of the list is the primary one. */
export interface TeacherAction {
  id: TeacherActionId;
  label: string;
  link: string;
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/** Admins hold every permission implicitly, like `PermissionsGuard`. */
function holds(user: AuthUserContext | undefined, permission: string): boolean {
  if (!user) return false;
  return ADMIN_ROLES.has(user.role?.toUpperCase() ?? '') || !!user.permissions?.includes(permission);
}

export interface ActionFacts {
  teacherId: string;
  row: TeacherRow;
  sections: TeacherSections;
  user: AuthUserContext | undefined;
  acceptsParentMessages: boolean;
  /** The caller is the teacher's own account (an admin who is the teacher matches row `admin` but is still the teacher). */
  isTeacher?: boolean;
  /**
   * *Ver como familia* (PPL-003-S04): the actions a default guardian gets. The caller is the teacher, so the
   * permission check reads a guardian's default permissions instead of the caller's.
   */
  previewAsFamily?: boolean;
}

/** The own-profile form (PPL-003-S04 FR .10). */
export const OWN_PROFILE_LINK = '/profile/teacher';
/** *Ver como familia* (PPL-003-S04 FR .8): renders `GET /teachers/me?as=family`. */
export const FAMILY_PREVIEW_LINK = '/profile/teacher/preview';

/**
 * Header actions of a row. Only actions whose target exists in the app today are sent:
 * - *Editar perfil*: `/teachers/:id/edit`, for whoever `sections.edit` lets write; the teacher's own *Editar mi perfil*
 *   goes to `/profile/teacher`.
 * - *Ver como familia*: the teacher's own preview of the family view (S04).
 * - *Enviar mensaje*: the direct-messages page, where a guardian picks the child and the teacher (COM-004).
 *   Direct messages are staff to guardians, so a colleague or an admin has nobody to write to here; a student
 *   has no access to the page. Omitted for family when the teacher turned parent messages off.
 * Left out for lack of a target: *Ver horario* (schedules are only the caller's own), *Asignar cursos* (no
 * per-teacher assignment screen).
 */
export function teacherActions(facts: ActionFacts): TeacherAction[] {
  const { teacherId, row, sections, user } = facts;
  const actions: TeacherAction[] = [];
  const edit = `/teachers/${teacherId}/edit`;
  if (sections.edit !== 'none') {
    if (row === 'self') actions.push({ id: 'edit-own', label: 'Editar mi perfil', link: OWN_PROFILE_LINK });
    else actions.push({ id: 'edit', label: 'Editar perfil', link: edit });
  }
  if (row === 'self' || facts.isTeacher) actions.push({ id: 'preview-family', label: 'Ver como familia', link: FAMILY_PREVIEW_LINK });
  const guardian = facts.previewAsFamily ? ({ role: 'PARENT', permissions: [...DEFAULT_ROLE_PERMISSIONS.PARENT] } as unknown as AuthUserContext) : user;
  if (row === 'family' && facts.acceptsParentMessages && holds(guardian, Perm.COMMUNICATION_DIRECT)) {
    actions.push({ id: 'message', label: 'Enviar mensaje', link: '/communication/direct' });
  }
  return actions;
}

export interface CourseFacts {
  id: string;
  name: string;
  subject?: { name: string } | null;
  weeklySchedules: { classGroupId: string; weekday: string }[];
  /** Active roster; absent for a family caller, who reads `FamilyCourseLink`s instead. */
  enrollments?: { student: { classGroupId: string | null; classGroup: { name: string } | null } }[];
}

/** A child of the family caller in one of the teacher's courses. */
export interface FamilyCourseLink {
  courseId: string;
  childName: string;
  groupId: string | null;
  groupName: string | null;
}

/** One line of *Cursos y grupos*: a course taken by one group. */
export interface TeacherCourseRow {
  courseId: string;
  /** The subject's name, or the course's when it has none. */
  subject: string;
  groupId: string | null;
  groupName: string | null;
  /** Students of the course in this group; `null` for family, who see no class sizes. */
  studentCount: number | null;
  /** Weekdays of the group's classes, Monday first (`MONDAY` … `SUNDAY`). */
  days: string[];
  /** Family only: first names of the caller's children in this row. */
  childNames: string[];
}

const WEEK_ORDER = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

function daysOf(course: CourseFacts, groupId: string | null): string[] {
  const slots = course.weeklySchedules.filter((s) => groupId === null || s.classGroupId === groupId);
  return [...new Set(slots.map((s) => s.weekday))].sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b));
}

/**
 * The course rows of the profile, from data read in one query. Staff get a row per course and group with
 * the student count; a course nobody takes yet is a single row without a group. Family get a row per
 * course and group of their children, with the children's first names and no counts (BR-PPL-001.3).
 */
export function buildCourseRows(courses: CourseFacts[], family: FamilyCourseLink[] | null): TeacherCourseRow[] {
  const rows: TeacherCourseRow[] = [];
  for (const course of courses) {
    const subject = course.subject?.name ?? course.name;
    if (family) {
      const byGroup = new Map<string, FamilyCourseLink[]>();
      for (const link of family.filter((l) => l.courseId === course.id)) {
        byGroup.set(link.groupId ?? '', [...(byGroup.get(link.groupId ?? '') ?? []), link]);
      }
      for (const links of byGroup.values()) {
        const { groupId, groupName } = links[0];
        rows.push({
          courseId: course.id,
          subject,
          groupId,
          groupName,
          studentCount: null,
          days: daysOf(course, groupId),
          childNames: [...new Set(links.map((l) => l.childName))],
        });
      }
      continue;
    }
    const groups = new Map<string, { groupId: string | null; groupName: string | null; count: number }>();
    for (const { student } of course.enrollments ?? []) {
      const key = student.classGroupId ?? '';
      const entry = groups.get(key) ?? { groupId: student.classGroupId, groupName: student.classGroup?.name ?? null, count: 0 };
      entry.count += 1;
      groups.set(key, entry);
    }
    if (!groups.size) groups.set('', { groupId: null, groupName: null, count: 0 });
    for (const { groupId, groupName, count } of groups.values()) {
      rows.push({ courseId: course.id, subject, groupId, groupName, studentCount: count, days: daysOf(course, groupId), childNames: [] });
    }
  }
  const byName = (a: string | null, b: string | null) => (a ?? '').localeCompare(b ?? '', 'es');
  return rows.sort((a, b) => byName(a.subject, b.subject) || byName(a.groupName, b.groupName));
}

/** The teacher's account role as admins read it (FR .7). */
export interface TeacherRoleSummary {
  name: string;
  /** Created by the school (belongs to an organization) rather than seeded. */
  custom: boolean;
  /** Permissions the role holds beyond the seeded `TEACHER` role. */
  extraPermissions: string[];
}

export interface StoredRole {
  name: string;
  organizationId: string | null;
  permissions: { descriptiveId: string }[];
}

const SEEDED_LABELS: Record<string, string> = {
  TEACHER: 'Docente',
  ORG_ADMIN: 'Administrador',
  STAFF: 'Personal administrativo',
};

/** The role's name and what it adds over `TEACHER`; `null` when the account has no role. */
export function roleSummary(role: StoredRole | null | undefined): TeacherRoleSummary | null {
  if (!role) return null;
  const custom = role.organizationId !== null;
  const seededTeacher = !custom && role.name === 'TEACHER';
  const base = new Set<string>(DEFAULT_ROLE_PERMISSIONS['TEACHER' as keyof typeof DEFAULT_ROLE_PERMISSIONS]);
  const extraPermissions = seededTeacher ? [] : role.permissions.map((p) => p.descriptiveId).filter((id) => !base.has(id)).sort();
  return { name: (!custom && SEEDED_LABELS[role.name]) || role.name, custom, extraPermissions };
}

/** A role as the form's *Rol* select offers it (BR .4). */
export interface TeacherRoleOption {
  id: string;
  /** The label: *Docente* for the seeded role, else the custom role's name. */
  name: string;
  description: string;
  custom: boolean;
  /** Permissions the role adds over `TEACHER`, sorted; the option lists them. */
  extraPermissions: string[];
  /** Whether the caller may assign it: every permission of the role is one the caller holds. */
  assignable: boolean;
  /** Why not, when `assignable` is false. */
  reason?: string;
}

export interface RoleWithPermissions extends StoredRole {
  id: string;
  description: string;
}

/**
 * The roles a teacher may be given: the seeded `TEACHER` role first, then the organization's custom roles by
 * name, each marked with whether the caller may assign it (`caller` is their role name and permissions). Other seeded roles (`ORG_ADMIN`, `PARENT`, …) and other organizations' roles are never offered.
 */
export function teacherRoleOptions(roles: RoleWithPermissions[], organizationId: string, caller: RoleCaller | null | undefined): TeacherRoleOption[] {
  return roles
    .filter((role) => isSelectableTeacherRole(role, organizationId))
    .map((role) => {
      const summary = roleSummary(role)!;
      const missing = missingPermissions(role, caller);
      return {
        id: role.id,
        name: summary.name,
        description: role.description,
        custom: summary.custom,
        extraPermissions: summary.extraPermissions,
        assignable: !missing.length,
        ...(missing.length ? { reason: 'Tiene permisos que tú no tienes.' } : {}),
      };
    })
    .sort((a, b) => Number(a.custom) - Number(b.custom) || a.name.localeCompare(b.name, 'es'));
}
