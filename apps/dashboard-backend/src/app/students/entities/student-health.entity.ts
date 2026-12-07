/** An allergy or condition of the full health record. */
export class HealthItem {
  id: string;
  kind: 'ALLERGY' | 'CONDITION';
  name: string;
  severity: 'LEVE' | 'MODERADA' | 'SEVERA';
  showInClassroom: boolean;
}

/** The emergency plan's file facts; the object itself is read through `GET /students/:id/health/plan-url`. */
export class HealthPlan {
  name: string;
  mimeType: string;
}

/** `GET` and `PUT /students/:id/health`: the full record (full health access only). */
export class StudentHealthRecord {
  bloodType: string;
  medications: string;
  items: HealthItem[];
  emergencyPlan: HealthPlan | null;
}

/** A classroom alert: the only part of an item that teachers and the student receive (BR .7). */
export class HealthAlert {
  kind: 'ALLERGY' | 'CONDITION';
  name: string;
  severity: 'LEVE' | 'MODERADA' | 'SEVERA';
}

/** The `health` section of a student profile. Full health access adds the record; alerts rows get `alerts` and `hasEmergencyPlan` only. */
export class StudentProfileHealth {
  alerts: HealthAlert[];
  /** Absent for the student's own view, which never opens the plan. */
  hasEmergencyPlan?: boolean;
  bloodType?: string;
  medications?: string;
  items?: HealthItem[];
  emergencyPlan?: HealthPlan | null;
}

/** `GET /students/:id/health/plan-url`: a short-lived link to the emergency plan. */
export class HealthPlanUrl {
  url: string;
  name: string;
  mimeType: string;
}

/** `POST /students/:id/health/plan-upload-url`. */
export class HealthPlanUploadUrl {
  uploadUrl: string;
  storageKey: string;
}
