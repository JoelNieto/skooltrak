import { ACCESS_ERRORS } from './access';
import { ATTENDANCE_ERRORS } from './attendance';
import { AUTH_ERRORS } from './auth';
import { COMMON_ERRORS } from './common';
import { COMMUNICATION_ERRORS } from './communication';
import { COURSE_ERRORS } from './courses';
import { FAMILY_ERRORS } from './family';
import { FILE_ERRORS } from './files';
import { FINANCE_ERRORS } from './finance';
import { GRADE_ERRORS } from './grades';
import { GROUP_ERRORS } from './groups';
import { ONBOARDING_ERRORS } from './onboarding';
import { SCHEDULE_ERRORS } from './schedules';
import { STORE_ERRORS } from './store';
import type { ErrorNamespace } from './types';
import { USER_ERRORS } from './users';
import { VALIDATION_ERRORS } from './validation';
import { WORK_ERRORS } from './work';

/**
 * Every API error text. To add an area: create a file that `satisfies ErrorNamespace` and list it
 * here; its keys become `<area>.<key>`.
 */
export const ERROR_CATALOG = {
  access: ACCESS_ERRORS,
  attendance: ATTENDANCE_ERRORS,
  auth: AUTH_ERRORS,
  common: COMMON_ERRORS,
  communication: COMMUNICATION_ERRORS,
  courses: COURSE_ERRORS,
  family: FAMILY_ERRORS,
  files: FILE_ERRORS,
  finance: FINANCE_ERRORS,
  grades: GRADE_ERRORS,
  groups: GROUP_ERRORS,
  onboarding: ONBOARDING_ERRORS,
  schedules: SCHEDULE_ERRORS,
  store: STORE_ERRORS,
  users: USER_ERRORS,
  validation: VALIDATION_ERRORS,
  work: WORK_ERRORS,
} satisfies Record<string, ErrorNamespace>;

type Catalog = typeof ERROR_CATALOG;

export type ErrorKey = { [N in keyof Catalog]: `${N}.${keyof Catalog[N] & string}` }[keyof Catalog];
