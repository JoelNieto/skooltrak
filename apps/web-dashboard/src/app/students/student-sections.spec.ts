import { hiddenSectionCount, hiddenSectionsMessage, StudentSections } from './student-sections';

const full: StudentSections = {
  documentId: 'full',
  birthDate: 'full',
  contact: 'full',
  guardianContact: 'full',
  emergencyContacts: 'full',
  health: 'full',
  grades: 'all',
  enrollmentCode: true,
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
      }),
    ).toBe(6);
  });

  it('does not count the enrollment code', () => {
    expect(hiddenSectionCount({ ...full, enrollmentCode: false })).toBe(0);
  });
});

describe('hiddenSectionsMessage', () => {
  it('is empty when nothing is hidden', () => {
    expect(hiddenSectionsMessage(0)).toBe('');
  });

  it('is singular for one and plural for more', () => {
    expect(hiddenSectionsMessage(1)).toBe('1 dato no se muestra a tu rol.');
    expect(hiddenSectionsMessage(2)).toBe('2 datos no se muestran a tu rol.');
  });
});
