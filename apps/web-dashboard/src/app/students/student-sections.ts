/**
 * The `sections` map `GET /api/v1/students/:id` returns (PPL-001 FR .5). The server decides what each
 * caller may see; the page renders from it. Typed here because the generated client types this
 * response as `void`.
 */
export interface StudentSections {
  /** `edit` = may upload, replace and remove the official photo. */
  photo: 'edit' | 'view';
  /** Image consent (FR .10): `edit` = may record it, `view` = may read the status, `none` = hidden. */
  photoConsent: 'edit' | 'view' | 'none';
  /** Photo proposals (FR .11): `propose` = a guardian may propose a photo for their child. */
  photoProposal: 'propose' | 'none';
  documentId: 'full' | 'masked' | 'none';
  birthDate: 'full' | 'dayMonth' | 'none';
  contact: 'full' | 'none';
  /** The household (FR .9): `edit` = admins change its address and phone, `view` = follows `contact`, `none` = absent. */
  household: 'edit' | 'view' | 'none';
  guardianContact: 'full' | 'names';
  emergencyContacts: 'full' | 'none';
  health: 'full' | 'alerts' | 'none';
  /** Learning supports (FR .12): `edit` = admins write, `view` = teachers and guardians read, `none` = absent. */
  supports: 'edit' | 'view' | 'none';
  grades: 'all' | 'own' | 'none';
  enrollmentCode: boolean;
  /** The profile activity card (admins only). */
  activity: boolean;
}

/** How many data groups are hidden or reduced for the caller (the enrollment code and activity card are tools, not data). */
export function hiddenSectionCount(sections: StudentSections | null | undefined): number {
  if (!sections) return 0;
  const { documentId, birthDate, contact, guardianContact, emergencyContacts, health, grades } = sections;
  return [
    documentId !== 'full',
    birthDate !== 'full',
    contact !== 'full',
    guardianContact !== 'full',
    emergencyContacts !== 'full',
    health !== 'full',
    grades !== 'all',
  ].filter(Boolean).length;
}

/** The Spanish name of a logged section, for the activity card. */
export function activitySectionLabel(section: string): string {
  switch (section) {
    case 'health':
      return 'Salud';
    case 'guardianContact':
      return 'Contacto de acudientes';
    default:
      return section;
  }
}
