import {
  canEditTeacher,
  formatBirthday,
  hiddenTeacherSectionCount,
  isTeacherFieldEditable,
  TEACHER_SELF_FIELDS,
  TEACHER_SELF_PRIVATE_FIELDS,
  TeacherSections,
} from './teacher-sections';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const full: TeacherSections = { photo: 'edit', private: 'full', birthday: 'full', workEmail: true, courses: 'all', edit: 'full', stats: true };

describe('hiddenTeacherSectionCount', () => {
  it('is zero for a caller who sees everything', () => {
    expect(hiddenTeacherSectionCount(full)).toBe(0);
    expect(hiddenTeacherSectionCount(undefined)).toBe(0);
  });

  it('counts private details, the work email and the reduced course list', () => {
    expect(hiddenTeacherSectionCount({ ...full, private: 'none' })).toBe(1);
    expect(hiddenTeacherSectionCount({ ...full, workEmail: false })).toBe(1);
    expect(hiddenTeacherSectionCount({ ...full, courses: 'family' })).toBe(1);
  });

  it('counts a colleague without VIEW_STAFF_PRIVATE as one and a family member as three', () => {
    expect(hiddenTeacherSectionCount({ photo: 'view', private: 'none', birthday: 'dayMonth', workEmail: true, courses: 'all', edit: 'none', stats: false })).toBe(1);
    expect(hiddenTeacherSectionCount({ photo: 'view', private: 'none', birthday: 'none', workEmail: false, courses: 'family', edit: 'none', stats: false })).toBe(3);
  });
});

describe('isTeacherFieldEditable', () => {
  it('lets a manager edit every field', () => {
    expect(isTeacherFieldEditable('firstName', 'full')).toBe(true);
    expect(isTeacherFieldEditable('documentId', 'full')).toBe(true);
  });

  it('lets the teacher edit only their own fields', () => {
    for (const field of TEACHER_SELF_FIELDS) expect(isTeacherFieldEditable(field, 'self')).toBe(true);
    for (const field of ['firstName', 'middleName', 'fatherName', 'motherName', 'documentId', 'birthDate', 'gender', 'hiredAt', 'email']) {
      expect(isTeacherFieldEditable(field, 'self')).toBe(false);
    }
  });

  it("keeps the teacher's own fields in line with BR-PPL-003.2", () => {
    expect([...TEACHER_SELF_FIELDS].sort()).toEqual(
      ['title', 'bio', 'education', 'teacherSince', 'officeHours', 'acceptsParentMessages', 'address', 'phoneNumber', 'personalEmail', 'shareBirthday'].sort(),
    );
    for (const field of ['employeeCode', 'hiredAt', 'roleId', 'gender']) expect(isTeacherFieldEditable(field, 'self')).toBe(false);
  });

  it('edits nothing for a read-only caller or while loading', () => {
    expect(isTeacherFieldEditable('bio', 'none')).toBe(false);
    expect(isTeacherFieldEditable('bio', undefined)).toBe(false);
  });
});

describe('canEditTeacher', () => {
  it('is true for full and self, false for none and missing sections', () => {
    expect(canEditTeacher({ ...full, edit: 'self' })).toBe(true);
    expect(canEditTeacher(full)).toBe(true);
    expect(canEditTeacher({ ...full, edit: 'none' })).toBe(false);
    expect(canEditTeacher(undefined)).toBe(false);
  });
});

describe("the teacher's own private fields", () => {
  it('are the four BR-PPL-003.2 allows, all inside the self fields', () => {
    expect([...TEACHER_SELF_PRIVATE_FIELDS].sort()).toEqual(['address', 'personalEmail', 'phoneNumber', 'shareBirthday']);
    for (const field of TEACHER_SELF_PRIVATE_FIELDS) expect(TEACHER_SELF_FIELDS).toContain(field);
    expect(isTeacherFieldEditable('shareBirthday', 'self')).toBe(true);
    expect(isTeacherFieldEditable('shareBirthday', 'none')).toBe(false);
  });
});

describe('formatBirthday', () => {
  it('writes the day and month in Spanish, never a year', () => {
    expect(formatBirthday({ day: 14, month: 3 }, es)).toBe('14 de marzo');
    expect(formatBirthday({ day: 1, month: 12 }, es)).toBe('1 de diciembre');
  });

  it('is empty when nothing is shared', () => {
    expect(formatBirthday(undefined, es)).toBe('');
    expect(formatBirthday(null, es)).toBe('');
  });
});
