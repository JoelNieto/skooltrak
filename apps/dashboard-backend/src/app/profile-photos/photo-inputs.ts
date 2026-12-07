/** `POST /students/:id/photo/upload-url` and `POST /teachers/:id/photo/upload-url`. */
export class PhotoUploadUrlInput {
  /** `image/jpeg`, `image/png` or `image/webp`. */
  mimeType: string;
  /** Byte length of the file to upload (≤ 5 MB); signed into the upload URL. */
  size: number;
}

/** `PUT /students/:id/photo` and `PUT /teachers/:id/photo`. */
export class SetPhotoInput {
  /** The `storageKey` the upload-url call returned. */
  storageKey: string;
}

/** `POST /students/photo-urls`. */
export class StudentPhotoUrlsInput {
  studentIds: string[];
}

/** `PUT /students/:id/photo-consent`. */
export class PhotoConsentInput {
  /** `GRANTED`, `DENIED` or `PENDING`. */
  status: 'GRANTED' | 'DENIED' | 'PENDING';
  /** The linked guardian who gave the answer; required for `GRANTED` and `DENIED`, ignored for `PENDING`. */
  grantedByParentId?: string;
  /** When the guardian answered (ISO date or date-time, not in the future); defaults to now. */
  grantedAt?: string;
}

/** A student's image consent as the profile and the consent endpoint return it. */
export class PhotoConsentView {
  status: 'GRANTED' | 'DENIED' | 'PENDING';
  grantedBy: { id: string; name: string } | null;
  grantedAt: Date | null;
}

/** `POST /students/:id/photo-proposals`. */
export class ProposePhotoInput {
  /** The `storageKey` the proposal upload-url call returned. */
  storageKey: string;
}

/** `POST /photo-proposals/:id/reject`. */
export class RejectProposalInput {
  /** Why the photo can't be used (≤ 300 characters); shown to the guardian. Optional. */
  reason?: string;
}

/** A photo proposal as the guardian sees it. `previewUrl` is set only while it is pending (the object is deleted once reviewed). */
export class PhotoProposalView {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
  previewUrl: string | null;
}

/** `GET /students/:id/photo-proposals/mine`: the caller's latest proposal for the child, or `null`. */
export class MyPhotoProposalView {
  proposal: PhotoProposalView | null;
}

/** One row of the review queue. */
export class PhotoProposalReviewItem extends PhotoProposalView {
  student: { id: string; name: string };
  guardian: { id: string; name: string };
  /** The current official photo (empty when the student has none). */
  currentPhotoUrl: string | null;
}
