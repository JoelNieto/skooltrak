import { canEditTeacher, hiddenTeacherSectionCount, isTeacherFieldEditable, TEACHER_SELF_FIELDS, TeacherSections } from './teacher-sections';

const full: TeacherSections = { photo: 'edit', private: 'full', workEmail: true, courses: 'all', edit: 'full' };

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
    expect(hiddenTeacherSectionCount({ photo: 'view', private: 'none', workEmail: true, courses: 'all', edit: 'none' })).toBe(1);
    expect(hiddenTeacherSectionCount({ photo: 'view', private: 'none', workEmail: false, courses: 'family', edit: 'none' })).toBe(3);
  });
});

describe('isTeacherFieldEditable', () => {
  it('lets a manager edit every field', () => {
    expect(isTeacherFieldEditable('firstName', 'full')).toBe(true);
    expect(isTeacherFieldEditable('documentId', 'full')).toBe(true);
  });

  it('lets the teacher edit only their own fields', () => {
    for (const field of TEACHER_SELF_FIELDS) expect(isTeacherFieldEditable(field, 'self')).toBe(true);
    for (const field of ['firstName', 'middleName', 'fatherName', 'motherName', 'documentId', 'birthDate', 'gender', 'memberSince', 'email']) {
      expect(isTeacherFieldEditable(field, 'self')).toBe(false);
    }
  });

  it('edits nothing for a read-only caller or while loading', () => {
    expect(isTeacherFieldEditable('about', 'none')).toBe(false);
    expect(isTeacherFieldEditable('about', undefined)).toBe(false);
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
