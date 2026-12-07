import { Perm } from '@/auth';
import type { AuthUserContext } from '@/auth';
import type { StudentRow, StudentSections } from './student-profile';

/**
 * What the profile page offers each row (PPL-002 FR .1, .4): the tab set and the header actions. The
 * server decides both from the row and the facts below; the page renders them and derives no role.
 * Only tabs whose content exists in the app today, and actions whose target exists, are sent.
 */

export type StudentTabId = 'summary' | 'grades' | 'attendance' | 'schedule' | 'family' | 'health' | 'activity';

export interface StudentTab {
  id: StudentTabId;
  label: string;
}

export type StudentActionId =
  | 'edit'
  | 'message-guardians'
  | 'report-card'
  | 'open-gradebook'
  | 'write-homeroom'
  | 'account-statement'
  | 'my-grades';

/** A header button: an in-app route and its query string. The first action of the list is the primary one. */
export interface StudentAction {
  id: StudentActionId;
  label: string;
  link: string;
  queryParams?: Record<string, string>;
}

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);

/** Admins hold every permission implicitly, like `PermissionsGuard`. */
export function holds(user: AuthUserContext | undefined, permission: string): boolean {
  if (!user) return false;
  return ADMIN_ROLES.has(user.role?.toUpperCase() ?? '') || !!user.permissions?.includes(permission);
}

/** The label of the grades tab per row: teachers see their course, students their own marks. */
function gradesLabel(row: StudentRow, sections: StudentSections): string {
  if (row === 'self') return 'Mis notas';
  if (row === 'teacher' && sections.grades === 'own') return 'Mi curso';
  return 'Académico';
}

/**
 * Tabs of a row, in display order. Documentos, Pagos and Hábitos are not sent yet: their content (enrollment
 * documents, per-student payments, per-student habits) doesn't exist. Familia (the household, PPL-002 FR .9) goes
 * to the rows that manage students; guardians, teachers and the student read it as a card in Resumen, where allowed.
 */
export function profileTabs(row: StudentRow, sections: StudentSections): StudentTab[] {
  const tabs: StudentTab[] = [{ id: 'summary', label: 'Resumen' }];
  if (sections.grades !== 'none') tabs.push({ id: 'grades', label: gradesLabel(row, sections) });
  // The matrix gives office staff neither grades nor attendance (PPL-001 §2).
  if (row !== 'staff') tabs.push({ id: 'attendance', label: 'Asistencia' });
  if (row === 'self') tabs.push({ id: 'schedule', label: 'Horario' });
  if ((row === 'admin' || row === 'staff') && sections.household !== 'none') tabs.push({ id: 'family', label: 'Familia' });
  // Teachers and students read their health alerts in Resumen; the tab is the record for the rest.
  if (sections.health !== 'none' && row !== 'teacher' && row !== 'self') tabs.push({ id: 'health', label: 'Salud' });
  if (sections.activity) tabs.push({ id: 'activity', label: 'Actividad' });
  return tabs;
}

/** The facts an action depends on, beyond the row. */
export interface ActionFacts {
  studentId: string;
  row: StudentRow;
  sections: StudentSections;
  user: AuthUserContext | undefined;
  /** For a teacher: the student's active courses they teach. */
  courseIds: string[];
  /** At least one guardian has signed in, so a direct message can reach someone. */
  guardianWithAccount: boolean;
  /** The student's group has a homeroom teacher with an account. */
  homeroomReachable: boolean;
}

/**
 * Header actions of a row. Targets: the edit form, the direct-messages page (COM-003 / COM-004), the
 * grade report, the teacher's gradebook, the family account statement and the student's own grades tab.
 * An action the caller couldn't use at its target (permission, nobody to write to) is left out.
 */
export function profileActions(facts: ActionFacts): StudentAction[] {
  const { studentId, row, sections, user, courseIds } = facts;
  const actions: StudentAction[] = [];
  const direct = holds(user, Perm.COMMUNICATION_DIRECT);

  if ((row === 'admin' || row === 'staff') && holds(user, Perm.MANAGE_STUDENTS)) {
    actions.push({ id: 'edit', label: 'Editar perfil', link: `/students/${studentId}/edit` });
  }
  // Staff start direct messages with guardians (COM-003 BR .1); guardians answer or write teachers.
  if ((row === 'admin' || row === 'staff' || row === 'teacher') && direct && facts.guardianWithAccount) {
    actions.push({ id: 'message-guardians', label: 'Mensaje a acudientes', link: '/communication/direct' });
  }
  if (row === 'teacher' && courseIds.length && holds(user, Perm.MANAGE_GRADES)) {
    actions.push({
      id: 'open-gradebook',
      label: 'Abrir en libreta',
      link: '/teacher/gradebook',
      queryParams: { course: courseIds[0] },
    });
  }
  if (row === 'admin' && holds(user, Perm.VIEW_STUDENTS)) {
    actions.push({ id: 'report-card', label: 'Boletín', link: `/students/${studentId}/grade-report` });
  }
  if (row === 'guardian' && direct && facts.homeroomReachable) {
    actions.push({ id: 'write-homeroom', label: 'Escribir al consejero', link: '/communication/direct' });
  }
  if (row === 'guardian' && holds(user, Perm.VIEW_FINANCIALS)) {
    actions.push({ id: 'account-statement', label: 'Estado de cuenta', link: '/parent/finances' });
  }
  if (row === 'self' && sections.grades !== 'none') {
    actions.push({ id: 'my-grades', label: 'Ver mis notas', link: `/students/${studentId}`, queryParams: { tab: 'grades' } });
  }
  return actions;
}
