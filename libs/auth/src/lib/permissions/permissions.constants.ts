/**
 * All platform permission descriptiveIds.
 * These are stored in the Permission table and referenced by roles.
 */
export enum Perm {
  // Schools
  MANAGE_SCHOOLS = 'MANAGE_SCHOOLS',
  VIEW_SCHOOLS = 'VIEW_SCHOOLS',

  // Teachers
  MANAGE_TEACHERS = 'MANAGE_TEACHERS',
  VIEW_TEACHERS = 'VIEW_TEACHERS',

  // Students
  MANAGE_STUDENTS = 'MANAGE_STUDENTS',
  VIEW_STUDENTS = 'VIEW_STUDENTS',

  // Parents
  MANAGE_PARENTS = 'MANAGE_PARENTS',
  VIEW_PARENTS = 'VIEW_PARENTS',

  // Courses
  MANAGE_COURSES = 'MANAGE_COURSES',
  VIEW_COURSES = 'VIEW_COURSES',

  // Subjects
  MANAGE_SUBJECTS = 'MANAGE_SUBJECTS',
  VIEW_SUBJECTS = 'VIEW_SUBJECTS',

  // Class Groups
  MANAGE_CLASS_GROUPS = 'MANAGE_CLASS_GROUPS',
  VIEW_CLASS_GROUPS = 'VIEW_CLASS_GROUPS',

  // Assignments
  MANAGE_ASSIGNMENTS = 'MANAGE_ASSIGNMENTS',
  VIEW_ASSIGNMENTS = 'VIEW_ASSIGNMENTS',
  SUBMIT_ASSIGNMENTS = 'SUBMIT_ASSIGNMENTS',

  // Attendance
  MANAGE_ATTENDANCE = 'MANAGE_ATTENDANCE',
  VIEW_ATTENDANCE = 'VIEW_ATTENDANCE',

  // Grades
  MANAGE_GRADES = 'MANAGE_GRADES',
  CUSTOMIZE_COURSES = 'CUSTOMIZE_COURSES',
  VIEW_GRADES = 'VIEW_GRADES',

  // Files
  MANAGE_FILES = 'MANAGE_FILES',
  VIEW_FILES = 'VIEW_FILES',

  // Quizzes
  MANAGE_QUIZZES = 'MANAGE_QUIZZES',
  VIEW_QUIZZES = 'VIEW_QUIZZES',

  // Schedules
  MANAGE_SCHEDULES = 'MANAGE_SCHEDULES',
  VIEW_SCHEDULES = 'VIEW_SCHEDULES',

  // Study Plans
  MANAGE_STUDY_PLANS = 'MANAGE_STUDY_PLANS',
  VIEW_STUDY_PLANS = 'VIEW_STUDY_PLANS',

  // Periods
  MANAGE_PERIODS = 'MANAGE_PERIODS',
  VIEW_PERIODS = 'VIEW_PERIODS',
  /** ASM-002: close and reopen a school's grading periods; no default role but ORG_ADMIN holds it. */
  CLOSE_PERIODS = 'CLOSE_PERIODS',

  // Financial
  MANAGE_FINANCIALS = 'MANAGE_FINANCIALS',
  VIEW_FINANCIALS = 'VIEW_FINANCIALS',
  PAY_FINANCIALS = 'PAY_FINANCIALS',

  // School store
  MANAGE_STORE = 'MANAGE_STORE',
  VIEW_STORE = 'VIEW_STORE',
  /** STO-001-S03: run the stores one manages (needs a StoreManager row). */
  OPERATE_STORE = 'OPERATE_STORE',

  // Roles & Permissions management
  MANAGE_ROLES = 'MANAGE_ROLES',
  MANAGE_PERMISSIONS = 'MANAGE_PERMISSIONS',

  // Communication platform
  COMMUNICATION_VIEW = 'COMMUNICATION_VIEW',
  COMMUNICATION_CHANNELS = 'COMMUNICATION_CHANNELS',
  COMMUNICATION_DIRECT = 'COMMUNICATION_DIRECT',
  // COM-004: the school inbox (Personal de la escuela)
  COMMUNICATION_INBOX = 'COMMUNICATION_INBOX',
  // Home dashboards (HOM-001)
  VIEW_SCHOOL_DASHBOARD = 'VIEW_SCHOOL_DASHBOARD',
  // Profile access (PPL-001): sensitive sections beyond a role's default row; custom roles only.
  VIEW_STUDENT_HEALTH = 'VIEW_STUDENT_HEALTH',
  VIEW_STUDENT_CONTACT = 'VIEW_STUDENT_CONTACT',
  VIEW_STAFF_PRIVATE = 'VIEW_STAFF_PRIVATE',
  MANAGE_PROFILE_PHOTOS = 'MANAGE_PROFILE_PHOTOS',
}

/**
 * Human-readable descriptions for each permission.
 */
export const PERMISSION_DESCRIPTIONS: Record<Perm, string> = {
  [Perm.MANAGE_SCHOOLS]: 'Create, update, and delete schools',
  [Perm.VIEW_SCHOOLS]: 'View school information',
  [Perm.MANAGE_TEACHERS]: 'Create, update, and delete teachers',
  [Perm.VIEW_TEACHERS]: 'View teacher information',
  [Perm.MANAGE_STUDENTS]: 'Create, update, and delete students',
  [Perm.VIEW_STUDENTS]: 'View student information',
  [Perm.MANAGE_PARENTS]: 'Create, update, and delete parents',
  [Perm.VIEW_PARENTS]: 'View parent information',
  [Perm.MANAGE_COURSES]: 'Create, update, and delete courses',
  [Perm.VIEW_COURSES]: 'View course information',
  [Perm.MANAGE_SUBJECTS]: 'Create, update, and delete subjects',
  [Perm.VIEW_SUBJECTS]: 'View subject information',
  [Perm.MANAGE_CLASS_GROUPS]: 'Create, update, and delete class groups',
  [Perm.VIEW_CLASS_GROUPS]: 'View class group information',
  [Perm.MANAGE_ASSIGNMENTS]: 'Create, update, and delete assignments',
  [Perm.VIEW_ASSIGNMENTS]: 'View assignment information',
  [Perm.SUBMIT_ASSIGNMENTS]: 'Submit assignment responses',
  [Perm.MANAGE_ATTENDANCE]: 'Record and manage attendance',
  [Perm.VIEW_ATTENDANCE]: 'View attendance records',
  [Perm.MANAGE_GRADES]: 'Create, update, and delete grades',
  [Perm.CUSTOMIZE_COURSES]: "Set the color and cover photo of one's own courses",
  [Perm.VIEW_GRADES]: 'View grade information',
  [Perm.MANAGE_FILES]: 'Upload and manage files',
  [Perm.VIEW_FILES]: 'View and download files',
  [Perm.MANAGE_QUIZZES]: 'Create, update, and delete quizzes',
  [Perm.VIEW_QUIZZES]: 'View quizzes',
  [Perm.MANAGE_SCHEDULES]: 'Create, update, and delete schedules',
  [Perm.VIEW_SCHEDULES]: 'View schedules',
  [Perm.MANAGE_STUDY_PLANS]: 'Create, update, and delete study plans',
  [Perm.VIEW_STUDY_PLANS]: 'View study plans',
  [Perm.MANAGE_PERIODS]: 'Create, update, and delete periods',
  [Perm.VIEW_PERIODS]: 'View periods',
  [Perm.CLOSE_PERIODS]: 'Close and reopen grading periods',
  [Perm.MANAGE_FINANCIALS]: 'Create, update, and delete charges and payments',
  [Perm.VIEW_FINANCIALS]: 'View financial balance and payment history',
  [Perm.PAY_FINANCIALS]: 'Pay family account charges online',
  [Perm.MANAGE_STORE]: 'Manage school store products, categories, and orders',
  [Perm.VIEW_STORE]: 'Browse the school store and place orders',
  [Perm.OPERATE_STORE]: 'Run the school stores one manages: products, stock and orders',
  [Perm.MANAGE_ROLES]: 'Create, update, and delete roles',
  [Perm.MANAGE_PERMISSIONS]: 'Manage permission assignments',
  [Perm.COMMUNICATION_VIEW]: 'Read channels and reply where allowed',
  [Perm.COMMUNICATION_CHANNELS]: 'Create and manage channels',
  [Perm.COMMUNICATION_DIRECT]: 'Use direct messages between staff and parents',
  [Perm.COMMUNICATION_INBOX]: "Answer parents' questions in the school inbox of the schools one handles",
  [Perm.VIEW_SCHOOL_DASHBOARD]: 'View the school dashboard on the home page',
  [Perm.VIEW_STUDENT_HEALTH]: "Read and edit a student's full health record",
  [Perm.VIEW_STUDENT_CONTACT]: "Read guardians' phones and emails on a student profile",
  [Perm.VIEW_STAFF_PRIVATE]: 'Read and edit staff personal details',
  [Perm.MANAGE_PROFILE_PHOTOS]: 'Upload, approve and remove official photos',
};

/** All permission values as an array */
export const ALL_PERMISSIONS = Object.values(Perm);

/**
 * Default role names used by the platform.
 */
export enum DefaultRole {
  ORG_ADMIN = 'ORG_ADMIN',
  TEACHER = 'TEACHER',
  /** COM-004: school office staff, the school inbox's handlers. */
  STAFF = 'STAFF',
  STUDENT = 'STUDENT',
  PARENT = 'PARENT',
}

/**
 * Default role-permission mapping.
 * ORG_ADMIN gets everything; other roles get a subset.
 *
 * The source of truth is `prisma/scripts/seed-roles-permissions.ts` (it writes the roles to the database);
 * `permissions.constants.spec.ts` fails when the two drift.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<DefaultRole, Perm[]> = {
  [DefaultRole.ORG_ADMIN]: ALL_PERMISSIONS as Perm[],
  // ORG_ADMIN gets MANAGE_FINANCIALS via ALL_PERMISSIONS

  [DefaultRole.TEACHER]: [
    // View
    Perm.VIEW_SCHOOLS,
    Perm.VIEW_TEACHERS,
    Perm.VIEW_STUDENTS,
    Perm.VIEW_PARENTS,
    Perm.VIEW_COURSES,
    Perm.VIEW_SUBJECTS,
    Perm.VIEW_CLASS_GROUPS,
    Perm.VIEW_STUDY_PLANS,
    Perm.VIEW_PERIODS,
    Perm.VIEW_SCHEDULES,
    Perm.VIEW_ASSIGNMENTS,
    Perm.VIEW_ATTENDANCE,
    Perm.VIEW_GRADES,
    Perm.VIEW_FILES,
    Perm.VIEW_QUIZZES,
    // Manage
    Perm.MANAGE_ASSIGNMENTS,
    Perm.MANAGE_ATTENDANCE,
    Perm.MANAGE_GRADES,
    Perm.CUSTOMIZE_COURSES,
    Perm.MANAGE_FILES,
    Perm.MANAGE_QUIZZES,
    Perm.VIEW_STORE,
    Perm.OPERATE_STORE,
    Perm.COMMUNICATION_VIEW,
    Perm.COMMUNICATION_CHANNELS,
    Perm.COMMUNICATION_DIRECT,
  ],

  [DefaultRole.STAFF]: [
    Perm.VIEW_SCHOOLS,
    Perm.VIEW_STUDENTS,
    Perm.VIEW_PARENTS,
    Perm.VIEW_CLASS_GROUPS,
    Perm.VIEW_STORE,
    Perm.OPERATE_STORE,
    Perm.COMMUNICATION_VIEW,
    Perm.COMMUNICATION_DIRECT,
    Perm.COMMUNICATION_INBOX,
  ],

  [DefaultRole.STUDENT]: [
    Perm.VIEW_FINANCIALS,
    Perm.VIEW_SCHOOLS,
    Perm.VIEW_TEACHERS,
    Perm.VIEW_STUDENTS,
    Perm.VIEW_COURSES,
    Perm.VIEW_SUBJECTS,
    Perm.VIEW_CLASS_GROUPS,
    Perm.VIEW_ASSIGNMENTS,
    Perm.SUBMIT_ASSIGNMENTS,
    Perm.VIEW_ATTENDANCE,
    Perm.VIEW_GRADES,
    Perm.VIEW_FILES,
    Perm.VIEW_QUIZZES,
    Perm.VIEW_SCHEDULES,
    Perm.VIEW_STUDY_PLANS,
    Perm.VIEW_PERIODS,
    Perm.VIEW_STORE,
    Perm.COMMUNICATION_VIEW,
  ],

  [DefaultRole.PARENT]: [
    Perm.VIEW_FINANCIALS,
    // FIN-001-S04: family checkout.
    Perm.PAY_FINANCIALS,
    Perm.VIEW_COURSES,
    // PPL-001 (2026-12-07): a guardian opens their children's teachers' profiles (scoped by BR .3).
    Perm.VIEW_TEACHERS,
    Perm.VIEW_ASSIGNMENTS,
    Perm.VIEW_ATTENDANCE,
    Perm.VIEW_GRADES,
    Perm.VIEW_SCHEDULES,
    Perm.VIEW_STORE,
    Perm.COMMUNICATION_VIEW,
    Perm.COMMUNICATION_DIRECT,
  ],
};

/**
 * Human-readable descriptions for each default role.
 */
export const DEFAULT_ROLE_DESCRIPTIONS: Record<DefaultRole, string> = {
  [DefaultRole.ORG_ADMIN]: 'Organization Administrator',
  [DefaultRole.TEACHER]: 'Teacher',
  [DefaultRole.STAFF]: 'School office staff',
  [DefaultRole.STUDENT]: 'Student',
  [DefaultRole.PARENT]: 'Parent or Guardian',
};
