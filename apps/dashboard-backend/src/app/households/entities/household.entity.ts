/** A student of a household as a sibling list shows them. */
export class HouseholdStudent {
  id: string;
  /** First name and paternal surname. */
  name: string;
  school: { id: string; name: string };
  group: { id: string; name: string } | null;
}

/** A guardian of a household, names only. */
export class HouseholdGuardian {
  id: string;
  name: string;
  relationship: string;
}

/** A household in a search result (the picker). */
export class HouseholdSummary {
  id: string;
  name: string;
  address: string;
  phone: string;
  addressNeedsReview: boolean;
  /** Names of the students, for telling two families apart. */
  students: { id: string; name: string }[];
  guardians: HouseholdGuardian[];
}

/** `GET` and `PUT /households/:id`. */
export class Household {
  id: string;
  name: string;
  address: string;
  phone: string;
  /** *Revisar dirección*: set by the migration when siblings had different addresses; saving the address clears it. */
  addressNeedsReview: boolean;
  /** `edit` for admins, `view` for staff with MANAGE_STUDENTS. */
  access: 'edit' | 'view';
  /** The household's students the caller could open (name, school, group). */
  students: HouseholdStudent[];
  guardians: HouseholdGuardian[];
}
