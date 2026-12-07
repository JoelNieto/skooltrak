import { activitySectionLabel, hiddenSectionCount, StudentSections } from './student-sections';

const full: StudentSections = {
  documentId: 'full',
  birthDate: 'full',
  contact: 'full',
  guardianContact: 'full',
  emergencyContacts: 'full',
  health: 'full',
  grades: 'all',
  enrollmentCode: true,
  activity: true,
};

describe('hiddenSectionCount', () => {
  it('is zero for a caller who sees everything', () => {
    expect(hiddenSectionCount(full)).toBe(0);
    expect(hiddenSectionCount(undefined)).toBe(0);
  });

  it('counts masked, reduced and hidden sections', () => {
    expect(hiddenSectionCount({ ...full, documentId: 'masked' })).toBe(1);
    // A teacher: no document or contact, birth day and month, guardian names, health alerts, own grades.
    expect(
      hiddenSectionCount({
        documentId: 'none',
        birthDate: 'dayMonth',
        contact: 'none',
        guardianContact: 'names',
        emergencyContacts: 'full',
        health: 'alerts',
        grades: 'own',
        enrollmentCode: false,
        activity: false,
      }),
    ).toBe(6);
  });

  it('does not count the enrollment code or the activity card', () => {
    expect(hiddenSectionCount({ ...full, enrollmentCode: false, activity: false })).toBe(0);
  });
});

describe('activitySectionLabel', () => {
  it('names the logged sections in Spanish', () => {
    expect(activitySectionLabel('health')).toBe('Salud');
    expect(activitySectionLabel('guardianContact')).toBe('Contacto de acudientes');
  });

  it('shows an unknown section as is rather than hiding the entry', () => {
    expect(activitySectionLabel('photo')).toBe('photo');
  });
});
