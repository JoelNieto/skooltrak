/** One allergy or condition in `PUT /students/:id/health`; the list order is kept. */
export class HealthItemInput {
  kind: 'ALLERGY' | 'CONDITION';
  /** Required, up to 120 characters. */
  name: string;
  severity: 'LEVE' | 'MODERADA' | 'SEVERA';
  /** *Mostrar en el aula*: the item becomes a classroom alert (name and severity only). Defaults to `false`. */
  showInClassroom?: boolean;
}

/** The emergency plan to attach: the `storageKey` the upload-url call returned and the file's name. */
export class HealthPlanInput {
  storageKey: string;
  /** The original file name, shown to viewers (up to 160 characters). */
  name: string;
}

/** `PUT /students/:id/health`: replaces the whole record and its item list in one transaction. */
export class StudentHealthInput {
  /** The form offers A+, A-, B+, B-, AB+, AB-, O+ and O-; any text up to 12 characters is kept (imported records), or empty. */
  bloodType?: string;
  /** Free text, up to 2000 characters. */
  medications?: string;
  items?: HealthItemInput[];
  /** Omit to keep the current plan, `null` to remove it, or a plan whose file was uploaded first. */
  emergencyPlan?: HealthPlanInput | null;
}

/** `POST /students/:id/health/plan-upload-url`. */
export class HealthPlanUploadUrlInput {
  /** `application/pdf`, `image/jpeg` or `image/png`. */
  mimeType: string;
  /** Byte length of the file to upload (at most 10 MB); signed into the upload URL. */
  size: number;
}
