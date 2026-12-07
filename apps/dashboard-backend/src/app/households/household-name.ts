/** *"Familia Castillo Pérez"*: the name of a household made from a student's surnames, as the migration names them (PPL-002 §5). */
export function householdName(fatherName: string | null | undefined, motherName: string | null | undefined): string {
  return ['Familia', fatherName?.trim(), motherName?.trim()].filter(Boolean).join(' ');
}
