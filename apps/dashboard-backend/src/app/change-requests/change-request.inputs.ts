import type { ChangeSection } from './change-request-sections';

export type ChangeRequestStatus = 'OPEN' | 'APPLIED' | 'REJECTED' | 'REPLACED';

/** `POST /students/:id/change-requests`. */
export class CreateChangeRequestInput {
  /** `PERSONAL`, `HOUSEHOLD`, `EMERGENCY_CONTACTS` or `HEALTH`. */
  section: ChangeSection;
  /**
   * The proposed values, validated like the direct save of the section. `PERSONAL`: any of `firstName`, `middleName`,
   * `fatherName`, `motherName`, `preferredName`, `documentId`, `birthDate` (yyyy-MM-dd), `gender`, `phone`. `HOUSEHOLD`:
   * `address` and/or `phone`. `EMERGENCY_CONTACTS`: `emergencyContacts`, the whole ordered list (1 to 5). `HEALTH`:
   * `bloodType`, `medications` and `items` (the emergency plan file can't be requested).
   */
  payload: Record<string, unknown>;
  /** Optional, up to 500 characters. */
  note?: string;
}

/** `POST /change-requests/:id/apply`. */
export class ApplyChangeRequestInput {
  /** Apply although a requested field changed since the request was sent (the first attempt answered `409` with both values). */
  confirm?: boolean;
}

/** `POST /change-requests/:id/reject`. */
export class RejectChangeRequestInput {
  /** Why the request isn't applied; required, up to 500 characters; shown to the guardian. */
  reason: string;
}

/** A change request as the guardian sees it. `REPLACED` ones are the guardian's history. */
export class ChangeRequestView {
  id: string;
  studentId: string;
  section: ChangeSection;
  status: ChangeRequestStatus;
  /** The proposed values. */
  payload: Record<string, unknown>;
  note: string | null;
  /** Why it was rejected. */
  reason: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
}

/** `GET /students/:id/change-requests`: the caller's requests for the child, newest first. */
export class MyChangeRequestsView {
  requests: ChangeRequestView[];
}

/** One row of the review queue: what was proposed against what the record holds now. */
export class ChangeRequestReviewItem extends ChangeRequestView {
  student: { id: string; name: string };
  guardian: { id: string; name: string };
  /** The values of the requested fields when the request was sent. */
  snapshot: Record<string, unknown>;
  /** The values of the same fields now. */
  current: Record<string, unknown>;
  /** The fields whose current value differs from the snapshot: applying needs a confirmation. */
  staleFields: string[];
  /** `HOUSEHOLD` only: the household's students, who all get the new address. */
  household: { name: string; students: { id: string; name: string }[] } | null;
}
