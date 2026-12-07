/**
 * The one line a profile shows under its header card when the server hid or masked something for the
 * caller's role (PPL-001 FR .4); empty when nothing is. Shared by the student and teacher profiles.
 */
export function hiddenSectionsMessage(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? '1 dato no se muestra a tu rol.' : `${count} datos no se muestran a tu rol.`;
}
