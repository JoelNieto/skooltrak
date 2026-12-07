/**
 * The `sections` map `GET /api/v1/students/:id` returns (PPL-001 FR .5). The server decides what each
 * caller may see; the page renders from it. Typed here because the generated client types this
 * response as `void`.
 */
export interface StudentSections {
  documentId: 'full' | 'masked' | 'none';
  birthDate: 'full' | 'dayMonth' | 'none';
  contact: 'full' | 'none';
  guardianContact: 'full' | 'names';
  emergencyContacts: 'full' | 'none';
  health: 'full' | 'alerts' | 'none';
  grades: 'all' | 'own' | 'none';
  enrollmentCode: boolean;
}

/** How many data groups are hidden or reduced for the caller (the enrollment code is a tool, not data). */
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

/** The one line shown under a card when something is hidden or masked; empty when nothing is. */
export function hiddenSectionsMessage(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? '1 dato no se muestra a tu rol.' : `${count} datos no se muestran a tu rol.`;
}
