/**
 * MOB-001-S02: `GET /api/v1/me/organizations`. The organizations where the caller has linked
 * children, each with the schools those children attend (FR-MOB-001.6) and the school's branding
 * (FR-MOB-001.7). The mobile app's school picker lists the schools.
 */
export interface MySchoolChild {
  id: string;
  name: string;
  classGroup: string | null;
}

export interface MySchool {
  id: string;
  name: string;
  shortName: string;
  /** A signed URL valid for about an hour, or null when the school has no logo or storage is off. */
  logoUrl: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  tertiaryColor: string | null;
  children: MySchoolChild[];
}

export interface MyOrganization {
  id: string;
  name: string;
  /** True for the session's active organization (BR-MOB-001.3). */
  active: boolean;
  schools: MySchool[];
}

/**
 * MOB-001-S04 (FR-MOB-001.11): the caller's pending account deletion request. The account is
 * deleted at `dueAt` unless the request is cancelled first (*Conservar mi cuenta*).
 */
export interface AccountDeletionRequestView {
  requestedAt: string;
  dueAt: string;
}
