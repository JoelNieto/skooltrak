import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';

// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse. The
// controllers only need the guards, decorators and Perm enum, so serve those from source.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('./prisma.service', () => ({ PrismaService: class {} }));
jest.mock('./class-groups/class-groups.service', () => ({ ClassGroupsService: class {} }));

import { Perm, PERMISSIONS_KEY } from '@/auth';
import { ClassGroupsController, GROUP_DENIED, PLAN_MISMATCH } from './class-groups/class-groups.controller';
import { SCHOOL_DENIED } from './org-scope';
import { admin as quizAdmin, ana, beto, guardian, otherAdmin, quizStore, student as quizStudent } from './quizzes/quiz-store.fake';
import { QuizGradingService } from './quizzes/quiz-grading.service';
import { QuizResultsService } from './quizzes/quiz-results.service';
import { QuizAnswersController } from './quizzes/quiz-answers.controller';
import { QuizzesController } from './quizzes/quizzes.controller';
import { QuizzesService } from './quizzes/quizzes.service';

/**
 * Class groups and quizzes check permission, organization and (quizzes) course ownership. Runs the
 * real controllers (and the quizzes' service) against in-memory stand-ins for the Prisma lookups.
 */

// Org 1: school SCH1, plan P1, group G1, course C1 taught by teacher-1.
// Org 2: school SCH9, plan P9, group G9, course C9. Quizzes have their own rows (quiz-store.fake).
const schools = [
  { id: 'SCH1', organizationId: 'org-1' },
  { id: 'SCH9', organizationId: 'org-2' },
];
const plans = [
  { id: 'P1', schoolId: 'SCH1' },
  { id: 'P9', schoolId: 'SCH9' },
];
const groups = [
  { id: 'G1', organizationId: 'org-1', schoolId: 'SCH1', studyPlanId: 'P1' },
  { id: 'G9', organizationId: 'org-2', schoolId: 'SCH9', studyPlanId: 'P9' },
];
const courses = [
  { id: 'C1', organizationId: 'org-1', schoolId: 'SCH1', teacherId: 'teacher-1' },
  { id: 'C9', organizationId: 'org-2', schoolId: 'SCH9', teacherId: 'teacher-9' },
];
const teachers = [
  { id: 'teacher-1', userId: 'u-teacher', organizationId: 'org-1' },
  { id: 'teacher-2', userId: 'u-teacher2', organizationId: 'org-1' },
  { id: 'teacher-9', userId: 'u-teacher9', organizationId: 'org-2' },
];
const byId =
  <T extends { id: string }>(rows: T[]) =>
  async ({ where }: { where: { id: string } }) =>
    rows.find((r) => r.id === where.id) ?? null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const countWhere = <T extends Record<string, unknown>>(rows: T[]) => async ({ where }: { where: any }) =>
  rows.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v)).length;

const students = [{ id: 'S1', userId: 'u-s1', organizationId: 'org-1', classGroupId: 'G1' }];

const prisma = {
  student: {
    findFirst: async ({ where }: { where: { userId: string; organizationId: string } }) =>
      students.find((st) => st.userId === where.userId && st.organizationId === where.organizationId) ?? null,
  },
  school: { findUnique: byId(schools) },
  classGroup: { findUnique: byId(groups) },
  course: { findUnique: byId(courses) },
  studyPlan: { count: countWhere(plans) },
  teacher: {
    count: countWhere(teachers),
    findFirst: async ({ where }: { where: { userId: string; organizationId: string } }) =>
      teachers.find((t) => t.userId === where.userId && t.organizationId === where.organizationId) ?? null,
  },
};

const user = (userId: string, role: string, organizationId: string | null = 'org-1') =>
  ({ user: { userId, role, organizationId, permissions: [] } }) as never;
const admin = user('u-admin', 'ORG_ADMIN');
const teacher = user('u-teacher', 'TEACHER');
const student = user('u-s1', 'STUDENT');

const mockService = () =>
  new Proxy({} as Record<string, jest.Mock>, {
    get: (target, key: string) => (target[key] ??= jest.fn(async () => ({}))),
  });
const perms = (target: object) => Reflect.getMetadata(PERMISSIONS_KEY, target) as Perm[] | undefined;

describe('Class group and quiz access', () => {
  it("class groups: VIEW/MANAGE_CLASS_GROUPS, the caller's organization only", async () => {
    const service = mockService();
    const controller = new ClassGroupsController(service as never, prisma as never);
    expect(perms(ClassGroupsController)).toEqual([Perm.VIEW_CLASS_GROUPS]);
    for (const write of [controller.create, controller.update, controller.remove]) {
      expect(perms(write)).toEqual([Perm.MANAGE_CLASS_GROUPS]);
    }

    await expect(controller.findOne(teacher, 'G9')).rejects.toThrow(new ForbiddenException(GROUP_DENIED));
    await expect(controller.findAll(teacher, { schoolId: 'SCH9' } as never)).rejects.toThrow(
      new ForbiddenException(SCHOOL_DENIED),
    );
    await expect(controller.findAllBySchoolId(student, 'SCH9')).rejects.toThrow(ForbiddenException);
    await expect(controller.findAllByCourseId(teacher, 'C9')).rejects.toThrow(ForbiddenException);
    await expect(controller.findAllByOrganizationId(admin, 'org-2')).rejects.toThrow(ForbiddenException);

    await controller.findAll(teacher, {} as never);
    expect(service['findAll']).toHaveBeenCalledWith({}, 'org-1', undefined);
    await controller.count(teacher, { schoolId: 'SCH1' } as never);
    expect(service['count']).toHaveBeenCalledWith({ schoolId: 'SCH1' }, 'org-1', undefined);
  });

  it("class group writes keep the group, plan and teacher in the caller's organization", async () => {
    const service = mockService();
    const controller = new ClassGroupsController(service as never, prisma as never);
    const input = { name: '8°C', schoolId: 'SCH1', studyPlanId: 'P1', teacherId: 'teacher-1', organizationId: 'org-2' };

    await controller.create(admin, input as never);
    expect(service['create']).toHaveBeenCalledWith({ ...input, organizationId: 'org-1' });
    await expect(controller.create(admin, { ...input, schoolId: 'SCH9' } as never)).rejects.toThrow(ForbiddenException);
    await expect(controller.create(admin, { ...input, studyPlanId: 'P9' } as never)).rejects.toThrow(
      new BadRequestException(PLAN_MISMATCH),
    );
    await expect(controller.create(admin, { ...input, teacherId: 'teacher-9' } as never)).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.update(admin, { id: 'G9', name: 'x' } as never)).rejects.toThrow(ForbiddenException);
    await expect(controller.update(admin, { id: 'G1', organizationId: 'org-2' } as never)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(controller.update(admin, { id: 'G1', schoolId: 'SCH9' } as never)).rejects.toThrow(ForbiddenException);
    await expect(controller.remove(admin, 'G9')).rejects.toThrow(ForbiddenException);
    await controller.update(admin, { id: 'G1', name: '8°A' } as never);
    expect(service['update']).toHaveBeenCalledTimes(1);
  });

  /** The real controller and service over a quiz of C1 (Ana's course), one of C2 and one of another organization. */
  const quizzes = () => {
    const store = quizStore();
    store.seed({ id: 'Q1' });
    store.seed({ id: 'Q2', courseId: 'C2' });
    store.seed({ id: 'Q9', courseId: 'C9' });
    store.seedQuestion({ id: 'q', quizId: 'Q1', type: 'SINGLE_CHOICE', question: '<p>?</p>', points: 1, position: 0 }, [
      { id: 'o1', option: 'A', isCorrect: true, position: 0 },
    ]);
    const controller = new QuizzesController(
      new QuizzesService(store.prisma),
      new QuizResultsService(store.prisma),
      new QuizGradingService(store.prisma),
      {} as never,
      {} as never,
    );
    const as = (user: unknown) => ({ user }) as never;
    return { store, controller, as };
  };

  it("quizzes: reads need MANAGE_QUIZZES and stay in the caller's organization and courses", async () => {
    const { controller, as } = quizzes();
    expect(perms(QuizzesController)).toEqual([Perm.MANAGE_QUIZZES]);
    expect(perms(QuizAnswersController)).toEqual([Perm.MANAGE_QUIZZES]);
    // No endpoint asks for less than the class does.
    const { results, attempt, publish, unpublish, toGrade, previewKey, correctKey } = controller;
    for (const each of [controller.findAll, controller.findOne, controller.create, controller.update, controller.remove, results, attempt, publish, unpublish, toGrade, previewKey, correctKey]) {
      expect(perms(each)).toBeUndefined();
    }
    const ids = async (user: unknown) => (await controller.findAll(as(user), {} as never)).data.map((q) => q.id);

    expect(await ids(ana)).toEqual(['Q1']);
    expect(await ids(beto)).toEqual(['Q2']);
    expect((await ids(quizAdmin)).sort()).toEqual(['Q1', 'Q2']);
    expect(await ids(otherAdmin)).toEqual(['Q9']);
    for (const [user, id] of [[ana, 'Q9'], [ana, 'Q2'], [quizStudent, 'Q1'], [quizAdmin, 'Q9'], [ana, 'none']] as const) {
      await expect(controller.findOne(as(user), id)).rejects.toThrow(new NotFoundException('Quiz no encontrado'));
    }
  });

  it("quiz writes need the course's teacher or an admin", async () => {
    const { store, controller, as } = quizzes();
    const input = { title: 'Q', courseId: 'C1', teacherId: 't-beto', organizationId: 'org-2' };

    for (const user of [beto, quizStudent, guardian, otherAdmin]) {
      await expect(controller.create(as(user), input as never)).rejects.toThrow(
        new NotFoundException('Curso no encontrado'),
      );
      await expect(controller.update(as(user), 'Q1', { title: 'x' })).rejects.toThrow(NotFoundException);
      await expect(controller.remove(as(user), 'Q1')).rejects.toThrow(NotFoundException);
    }
    await expect(controller.update(as(ana), 'Q1', { courseId: 'C9' })).rejects.toThrow(NotFoundException);
    expect(store.writes).toEqual([]);

    await controller.create(as(ana), input as never);
    expect(store.rows().quizzes[store.rows().quizzes.length - 1]).toMatchObject({ organizationId: 'org-1', teacherId: 't-ana' });
    await controller.update(as(quizAdmin), 'Q1', { title: 'Nuevo', organizationId: 'org-2' } as never);
    expect(store.rows().quizzes[0]).toMatchObject({ title: 'Nuevo', organizationId: 'org-1' });
    await controller.remove(as(ana), 'Q1');
    expect(store.rows().quizzes.map((q) => q.id)).not.toContain('Q1');
  });

  it("only the course's teacher and admins see a quiz's correct options", async () => {
    const { controller, as } = quizzes();
    for (const user of [ana, quizAdmin]) {
      expect((await controller.findOne(as(user), 'Q1')).questions[0].options[0].isCorrect).toBe(true);
    }
    for (const user of [quizStudent, guardian, beto]) {
      await expect(controller.findOne(as(user), 'Q1')).rejects.toThrow(NotFoundException);
    }
  });

  it('students only see their own group, without classmates\' document ids', async () => {
    const service = mockService();
    service['findAllBySchoolId'] = jest.fn(async () => groups.filter((g) => g.organizationId === 'org-1').concat([
      { id: 'G2', organizationId: 'org-1', schoolId: 'SCH1', studyPlanId: 'P1' },
    ]));
    const controller = new ClassGroupsController(service as never, prisma as never);

    await controller.findOne(student, 'G1');
    expect(service['findOne']).toHaveBeenCalledWith('G1', 'S1');
    await controller.findOne(teacher, 'G1');
    expect(service['findOne']).toHaveBeenLastCalledWith('G1', undefined);
    groups.push({ id: 'G2', organizationId: 'org-1', schoolId: 'SCH1', studyPlanId: 'P1' });
    try {
      await expect(controller.findOne(student, 'G2')).rejects.toThrow(new ForbiddenException(GROUP_DENIED));
    } finally {
      groups.pop();
    }
    await expect(controller.findOne(user('u-nostudent', 'STUDENT'), 'G1')).rejects.toThrow(ForbiddenException);

    await controller.findAll(student, {} as never);
    expect(service['findAll']).toHaveBeenLastCalledWith({}, 'org-1', ['G1']);
    await controller.findAll(teacher, {} as never);
    expect(service['findAll']).toHaveBeenLastCalledWith({}, 'org-1', undefined);
    expect((await controller.findAllBySchoolId(student, 'SCH1')).map((g) => g.id)).toEqual(['G1']);
    expect((await controller.findAllBySchoolId(teacher, 'SCH1')).map((g) => g.id)).toEqual(['G1', 'G2']);
  });
});
