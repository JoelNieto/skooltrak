jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));

import { Perm } from '@/auth';
import { profileActions, profileTabs } from './student-profile-layout';
import { sectionsFor, StudentRow } from './student-profile';

/** PPL-002-S01: the tab set and header actions are decided per row on the server (FR .1, .4). */

const user = (role: string, ...permissions: string[]) => ({ userId: 'u', role, organizationId: 'org-1', permissions });
const labels = (row: StudentRow, homeroom = false) => profileTabs(row, sectionsFor(row, homeroom)).map((t) => t.label);

describe('profile tabs per row', () => {
  it('sends the admin the tabs whose content exists today', () => {
    // Documentos (a later FRD) is left out.
    expect(labels('admin')).toEqual(['Resumen', 'Académico', 'Asistencia', 'Familia', 'Salud', 'Actividad']);
  });

  it('gives a teacher Mi curso, or Académico when they see every course (homeroom)', () => {
    expect(labels('teacher')).toEqual(['Resumen', 'Mi curso', 'Asistencia']);
    expect(labels('teacher', true)).toEqual(['Resumen', 'Académico', 'Asistencia']);
  });

  it('sends Familia only to the rows that manage students; the others read the household in Resumen', () => {
    for (const row of ['teacher', 'guardian', 'self'] as const) expect(labels(row)).not.toContain('Familia');
  });

  it('gives a guardian Salud but not Pagos (no per-student payments yet)', () => {
    expect(labels('guardian')).toEqual(['Resumen', 'Académico', 'Asistencia', 'Salud']);
  });

  it('gives the student Mis notas and Horario, with their health in Resumen', () => {
    expect(labels('self')).toEqual(['Resumen', 'Mis notas', 'Asistencia', 'Horario']);
  });

  it('gives office staff neither grades nor attendance, but the Familia tab', () => {
    expect(labels('staff')).toEqual(['Resumen', 'Familia', 'Salud']);
  });

  it('uses stable ids', () => {
    expect(profileTabs('admin', sectionsFor('admin')).map((t) => t.id)).toEqual(['summary', 'grades', 'attendance', 'family', 'health', 'activity']);
  });
});

describe('header actions per row', () => {
  const base = { studentId: 'ana', courseIds: [] as string[], guardianWithAccount: true, homeroomReachable: true };
  const actions = (row: StudentRow, u: ReturnType<typeof user>, extra: Partial<Parameters<typeof profileActions>[0]> = {}) =>
    profileActions({ ...base, row, sections: sectionsFor(row), user: u, ...extra });

  it('gives the admin Editar perfil, Mensaje a acudientes and Boletín', () => {
    expect(actions('admin', user('ORG_ADMIN')).map((a) => [a.label, a.link])).toEqual([
      ['Editar perfil', '/students/ana/edit'],
      ['Mensaje a acudientes', '/communication/direct'],
      ['Boletín', '/students/ana/grade-report'],
    ]);
  });

  it('gives the teacher the message and the gradebook of their course', () => {
    const teacher = user('TEACHER', Perm.COMMUNICATION_DIRECT, Perm.MANAGE_GRADES, Perm.VIEW_STUDENTS);
    expect(actions('teacher', teacher, { courseIds: ['c-math'] })).toEqual([
      { id: 'message-guardians', label: 'Mensaje a acudientes', link: '/communication/direct' },
      { id: 'open-gradebook', label: 'Abrir en libreta', link: '/teacher/gradebook', queryParams: { course: 'c-math' } },
    ]);
  });

  it('leaves out the gradebook for a homeroom teacher with no course, and the message with nobody to write to', () => {
    const teacher = user('TEACHER', Perm.COMMUNICATION_DIRECT, Perm.MANAGE_GRADES);
    expect(actions('teacher', teacher, { guardianWithAccount: false }).map((a) => a.id)).toEqual([]);
  });

  it('gives the guardian Escribir al consejero and Estado de cuenta', () => {
    const parent = user('PARENT', Perm.COMMUNICATION_DIRECT, Perm.VIEW_FINANCIALS);
    expect(actions('guardian', parent).map((a) => [a.label, a.link])).toEqual([
      ['Escribir al consejero', '/communication/direct'],
      ['Estado de cuenta', '/parent/finances'],
    ]);
    expect(actions('guardian', parent, { homeroomReachable: false }).map((a) => a.id)).toEqual(['account-statement']);
  });

  it('gives the student a link to their grades tab', () => {
    expect(actions('self', user('STUDENT'))).toEqual([
      { id: 'my-grades', label: 'Ver mis notas', link: '/students/ana', queryParams: { tab: 'grades' } },
    ]);
  });

  it('gives office staff the edit form only with MANAGE_STUDENTS', () => {
    expect(actions('staff', user('Secretaría', Perm.MANAGE_STUDENTS)).map((a) => a.id)).toEqual(['edit']);
    expect(actions('staff', user('Secretaría')).map((a) => a.id)).toEqual([]);
  });
});
