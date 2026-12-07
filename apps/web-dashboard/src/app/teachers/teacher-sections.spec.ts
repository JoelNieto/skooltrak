import { hiddenTeacherSectionCount, TeacherSections } from './teacher-sections';

const full: TeacherSections = { private: 'full', workEmail: true, courses: 'all' };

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
    expect(hiddenTeacherSectionCount({ private: 'none', workEmail: true, courses: 'all' })).toBe(1);
    expect(hiddenTeacherSectionCount({ private: 'none', workEmail: false, courses: 'family' })).toBe(3);
  });
});
