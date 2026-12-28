/**
 * Seed script to create global permissions and default roles.
 *
 * - Permissions are global (no org association).
 * - The 4 default roles (ORG_ADMIN, TEACHER, STUDENT, PARENT) are global
 *   (organizationId = null).
 * - Organizations can later create additional custom roles via the API.
 *
 * This script is idempotent — safe to re-run.
 *
 * Run with: bun run prisma/scripts/seed-roles-permissions.ts
 */

import 'dotenv/config';
import { PrismaClient } from '../../generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

// ── Permission & role definitions ──────────────────────────────────────────

enum Perm {
  MANAGE_SCHOOLS = 'MANAGE_SCHOOLS',
  VIEW_SCHOOLS = 'VIEW_SCHOOLS',
  MANAGE_TEACHERS = 'MANAGE_TEACHERS',
  VIEW_TEACHERS = 'VIEW_TEACHERS',
  MANAGE_STUDENTS = 'MANAGE_STUDENTS',
  VIEW_STUDENTS = 'VIEW_STUDENTS',
  MANAGE_PARENTS = 'MANAGE_PARENTS',
  VIEW_PARENTS = 'VIEW_PARENTS',
  MANAGE_COURSES = 'MANAGE_COURSES',
  VIEW_COURSES = 'VIEW_COURSES',
  MANAGE_SUBJECTS = 'MANAGE_SUBJECTS',
  VIEW_SUBJECTS = 'VIEW_SUBJECTS',
  MANAGE_CLASS_GROUPS = 'MANAGE_CLASS_GROUPS',
  VIEW_CLASS_GROUPS = 'VIEW_CLASS_GROUPS',
  MANAGE_ASSIGNMENTS = 'MANAGE_ASSIGNMENTS',
  VIEW_ASSIGNMENTS = 'VIEW_ASSIGNMENTS',
  SUBMIT_ASSIGNMENTS = 'SUBMIT_ASSIGNMENTS',
  MANAGE_ATTENDANCE = 'MANAGE_ATTENDANCE',
  VIEW_ATTENDANCE = 'VIEW_ATTENDANCE',
  MANAGE_GRADES = 'MANAGE_GRADES',
  CUSTOMIZE_COURSES = 'CUSTOMIZE_COURSES',
  VIEW_GRADES = 'VIEW_GRADES',
  MANAGE_FILES = 'MANAGE_FILES',
  VIEW_FILES = 'VIEW_FILES',
  MANAGE_QUIZZES = 'MANAGE_QUIZZES',
  VIEW_QUIZZES = 'VIEW_QUIZZES',
  MANAGE_SCHEDULES = 'MANAGE_SCHEDULES',
  VIEW_SCHEDULES = 'VIEW_SCHEDULES',
  MANAGE_STUDY_PLANS = 'MANAGE_STUDY_PLANS',
  VIEW_STUDY_PLANS = 'VIEW_STUDY_PLANS',
  MANAGE_PERIODS = 'MANAGE_PERIODS',
  VIEW_PERIODS = 'VIEW_PERIODS',
  /** ASM-002: close and reopen a school's grading periods; no default role but ORG_ADMIN holds it. */
  CLOSE_PERIODS = 'CLOSE_PERIODS',
  MANAGE_FINANCIALS = 'MANAGE_FINANCIALS',
  VIEW_FINANCIALS = 'VIEW_FINANCIALS',
  PAY_FINANCIALS = 'PAY_FINANCIALS',
  // School store (previously granted only by add-store-permissions.ts; re-seeding stripped them)
  MANAGE_STORE = 'MANAGE_STORE',
  VIEW_STORE = 'VIEW_STORE',
  OPERATE_STORE = 'OPERATE_STORE',
  MANAGE_ROLES = 'MANAGE_ROLES',
  MANAGE_PERMISSIONS = 'MANAGE_PERMISSIONS',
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

const PERMISSION_DESCRIPTIONS: Record<Perm, string> = {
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

const ALL_PERMISSIONS = Object.values(Perm);

interface RoleDef {
  name: string;
  description: string;
  permissions: Perm[];
}

const DEFAULT_ROLES: RoleDef[] = [
  {
    name: 'SYSADMIN',
    description: 'System Administrator',
    permissions: ALL_PERMISSIONS as Perm[],
  },
  {
    name: 'ORG_ADMIN',
    description: 'Organization Administrator',
    permissions: ALL_PERMISSIONS as Perm[],
  },
  {
    name: 'TEACHER',
    description: 'Teacher',
    permissions: [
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
  },
  {
    // COM-004: school office staff (Personal administrativo), the school inbox's handlers.
    name: 'STAFF',
    description: 'School office staff',
    permissions: [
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
  },
  {
    name: 'STUDENT',
    description: 'Student',
    permissions: [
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
  },
  {
    name: 'PARENT',
    description: 'Parent or Guardian',
    permissions: [
      Perm.VIEW_FINANCIALS,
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
  },
];

// ── Main ───────────────────────────────────────────────────────────────────

const adapter = new PrismaPg({
  connectionString: process.env['DATABASE_URL']!,
});
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Seeding permissions and default roles...\n');

  await prisma.$transaction(async (tx) => {
    // 1. Upsert all permissions
    const permissionMap = new Map<string, string>(); // descriptiveId → id

    for (const descriptiveId of ALL_PERMISSIONS) {
      const perm = await tx.permission.upsert({
        where: { descriptiveId },
        update: { description: PERMISSION_DESCRIPTIONS[descriptiveId] },
        create: {
          descriptiveId,
          description: PERMISSION_DESCRIPTIONS[descriptiveId],
        },
      });
      permissionMap.set(descriptiveId, perm.id);
    }

    console.log(`✓ Upserted ${permissionMap.size} permissions`);

    // 2. Upsert global default roles (organizationId = null)
    // Prisma doesn't support null in composite unique where, so use findFirst + create/update
    for (const roleDef of DEFAULT_ROLES) {
      const permissionConnections = roleDef.permissions.map((p) => ({
        id: permissionMap.get(p)!,
      }));

      const existing = await tx.role.findFirst({
        where: { name: roleDef.name, organizationId: null },
      });

      if (existing) {
        await tx.role.update({
          where: { id: existing.id },
          data: {
            description: roleDef.description,
            permissions: { set: permissionConnections },
          },
        });
      } else {
        await tx.role.create({
          data: {
            name: roleDef.name,
            description: roleDef.description,
            permissions: { connect: permissionConnections },
          },
        });
      }

      console.log(`✓ Upserted global role: ${roleDef.name} (${roleDef.permissions.length} permissions)`);
    }

    // 3. Sync org-specific roles: ensure they have the same permissions as their global counterparts
    for (const roleDef of DEFAULT_ROLES) {
      const permissionConnections = roleDef.permissions.map((p) => ({
        id: permissionMap.get(p)!,
      }));

      const orgRoles = await tx.role.findMany({
        where: {
          name: roleDef.name,
          organizationId: { not: null },
        },
      });

      for (const orgRole of orgRoles) {
        await tx.role.update({
          where: { id: orgRole.id },
          data: {
            permissions: { set: permissionConnections },
          },
        });
      }

      if (orgRoles.length > 0) {
        console.log(`✓ Synced ${orgRoles.length} org-specific ${roleDef.name} role(s)`);
      }
    }
  }, {
    // Every statement above is a sequential round trip, and step 3 grows with the number of
    // organizations. Against a remote database (Neon, from CI on each deploy) that outlasts
    // Prisma's 5 s default, which then aborts the whole seed mid-way.
    maxWait: 10_000,
    timeout: 120_000,
  });

  console.log('\n========================================');
  console.log('Permissions and default roles seeded successfully!');
  console.log('========================================');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
