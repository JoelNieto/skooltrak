/** A student's emergency contact as the profile and `PUT /students/:id/emergency-contacts` return it. */
export class EmergencyContact {
  id: string;
  name: string;
  /** May be empty. */
  relationship: string;
  phone: string;
  /** Call order, 1..5. */
  priority: number;
}
