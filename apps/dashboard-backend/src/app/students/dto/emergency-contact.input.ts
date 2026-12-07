/** One emergency contact in `PUT /students/:id/emergency-contacts` and `POST /students`; the list order is the call order. */
export class EmergencyContactInput {
  /** Who to call. */
  name: string;
  /** How they relate to the student (e.g. "Tía"); optional. */
  relationship?: string;
  /** Digits, spaces, `-` and `+`. */
  phone: string;
}
