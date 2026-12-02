import { displayNameOf, mobileAccessFor, MobileUser } from './mobile-access';

const user = (role: string | null, onboardingStep: string | null = 'completed'): MobileUser => ({
  id: 'u1',
  email: 'paula@familia.test',
  firstName: 'Paula',
  lastName: 'Acudiente',
  onboardingStep,
  role: role ? { name: role } : null,
});

describe('mobileAccessFor', () => {
  it('@FR-MOB-001.8 gives the family app to a guardian who finished onboarding', () => {
    expect(mobileAccessFor(user('PARENT'))).toBe('family');
    // Accounts created by staff have no onboarding step.
    expect(mobileAccessFor(user('PARENT', null))).toBe('family');
  });

  it.each(['ORG_ADMIN', 'ADMIN', 'TEACHER', 'STAFF', 'STUDENT', 'SYSADMIN'])(
    '@FR-MOB-001.8 sends %s to the web-only screen (BR-MOB-001.4)',
    (role) => {
      expect(mobileAccessFor(user(role))).toBe('web-only');
    },
  );

  it('@FR-MOB-001.8 asks a user without a role to finish setting up on the web', () => {
    expect(mobileAccessFor(user(null, 'choose-path'))).toBe('finish-setup');
    expect(mobileAccessFor(user(null, null))).toBe('finish-setup');
  });

  it.each(['choose-path', 'school-setup', 'waiting-approval'])(
    '@FR-MOB-001.8 asks a guardian whose onboarding is at %s to finish on the web',
    (step) => {
      expect(mobileAccessFor(user('PARENT', step))).toBe('finish-setup');
    },
  );
});

describe('displayNameOf', () => {
  it('prefers first and last name, then display name, then email', () => {
    expect(displayNameOf(user('PARENT'))).toBe('Paula Acudiente');
    expect(displayNameOf({ id: 'u', email: 'a@b.test', firstName: '', lastName: '', displayName: 'Pau' })).toBe('Pau');
    expect(displayNameOf({ id: 'u', email: 'a@b.test' })).toBe('a@b.test');
  });
});
