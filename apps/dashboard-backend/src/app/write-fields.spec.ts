jest.mock('./prisma.service', () => ({ PrismaService: class {} }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AssignmentsService } from './assignments/assignments.service';
import { AttendanceService } from './attendance/attendance.service';
import { ClassGroupsService } from './class-groups/class-groups.service';
import { CoursesService } from './courses/courses.service';
import { FilesService } from './files/files.service';
import { GradeBucketsService } from './grade-buckets/grade-buckets.service';
import { GradesService } from './grades/grades.service';
import { GroupsSchedulesService } from './groups-schedules/groups-schedules.service';
import { HabitEvaluationsService } from './habit-evaluations/habit-evaluations.service';
import { ParentsService } from './parents/parents.service';
import { PeriodsService } from './periods/periods.service';
import { QuizzesService } from './quizzes/quizzes.service';
import { SchoolsService } from './schools/schools.service';
import { StoreService } from './store/store.service';
import { StudentsService } from './students/students.service';
import { TeachersService } from './teachers/teachers.service';

type Args = { where?: unknown; data?: Record<string, unknown>; create?: unknown };
type Call = [string, Args];

/** A Prisma stand-in: records every query as `model.method` and answers what `answers` says (`{}` otherwise). */
function fakePrisma(answers: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const models: Record<string, unknown> = {};
  const prisma: any = new Proxy(models, {
    get: (_target, model: string) => {
      if (model === 'then') return undefined;
      // The assignment key sequence's raw statements.
      if (model === '$executeRaw') return async () => 1;
      if (model === '$queryRaw') return async () => [{ last: 1 }];
      if (model === '$transaction') {
        return (work: any) => (typeof work === 'function' ? work(prisma) : Promise.all(work));
      }
      return new Proxy(
        {},
        {
          get: (_m, method: string) => async (args: Args) => {
            const name = `${model}.${method}`;
            calls.push([name, args]);
            return name in answers ? answers[name] : {};
          },
        },
      );
    },
  });
  const args = (name: string) => calls.find(([called]) => called === name)?.[1] as Required<Args>;
  const writes = () =>
    calls.filter(([name]) => /\.(create|createMany|update|updateMany|upsert|delete|deleteMany)$/.test(name));
  return { prisma, args, writes };
}

const user = { userId: 'u-1', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] };
const request = { user } as never;
const config = { get: () => undefined } as never;

/** Keys no request may write, in the shapes Prisma would act on. */
const EXTRA = {
  id: 'other-id',
  organization: { connect: { id: 'org-2' } },
  userId: 'u-other',
  createdAt: '2000-01-01T00:00:00.000Z',
  notAColumn: { create: {} },
};

const date = new Date('2026-03-02T12:00:00.000Z');

/** Service writes whose `data` is exactly the fields sent, plus what the server adds. */
const CASES: {
  name: string;
  write: string;
  fields: Record<string, unknown>;
  added?: Record<string, unknown>;
  run: (prisma: any, body: any) => unknown;
}[] = [
  {
    name: 'periods.create',
    write: 'period.create',
    fields: { name: 'I', shortName: 'I', year: 2026, startDate: date, endDate: date },
    added: { schoolId: null },
    run: (prisma, body) => new PeriodsService(prisma).create(body),
  },
  {
    name: 'periods.update',
    write: 'period.update',
    fields: { name: 'I', shortName: 'I', year: 2026, startDate: date, endDate: date },
    run: (prisma, body) => new PeriodsService(prisma).update('per-1', body),
  },
  ...(['create', 'update'] as const).map((method) => ({
    name: `groups-schedules.${method}`,
    write: `classGroupWeeklySchedule.${method}`,
    fields: {
      classGroupId: 'g-1',
      courseId: 'c-1',
      weekday: 'MONDAY',
      location: '',
      remote: true,
      remoteLink: 'https://x',
      startTime: '08:00',
      endTime: '09:00',
      recess: false,
    },
    run: (prisma: any, body: any) => {
      const service = new GroupsSchedulesService(prisma);
      return method === 'create' ? service.create(body) : service.update('s-1', body);
    },
  })),
  ...(['create', 'update'] as const).map((method) => ({
    name: `grade-buckets.${method}`,
    write: `gradeBucket.${method}`,
    fields: { name: 'Diario', weight: 40, courseId: 'c-1' },
    run: (prisma: any, body: any) => {
      const service = new GradeBucketsService(prisma);
      return method === 'create' ? service.create(body) : service.update('b-1', body);
    },
  })),
  {
    name: 'files.create',
    write: 'file.create',
    fields: { name: 'a.pdf', mimeType: 'application/pdf', size: 1, storageKey: 'courses/c-1/u-1/2026-11-16T14-00-00-000Z-a.pdf' },
    added: { ownerId: 'u-1', organizationId: 'org-1' },
    run: (prisma, body) => new FilesService(prisma, config, request).create(body),
  },
  {
    name: 'grades.create',
    write: 'grade.create',
    fields: {
      title: 'T',
      comments: 'c',
      courseId: 'c-1',
      bucketId: 'b-1',
      periodId: 'p-1',
      date,
      published: false,
      assignmentId: null,
    },
    added: { studentGrades: { create: [] } },
    run: (prisma, body) => new GradesService(prisma).create(body),
  },
  {
    name: 'grades.update',
    write: 'grade.update',
    fields: { title: 'T', comments: 'c', courseId: 'c-1', bucketId: 'b-1', periodId: 'p-1', date, assignmentId: null },
    run: (prisma, body) => new GradesService(prisma).update('gr-1', body),
  },
  {
    name: 'class-groups.create',
    write: 'classGroup.create',
    fields: {
      name: '7A',
      organizationId: 'org-1',
      schoolId: 'sc-1',
      studyPlanId: 'sp-1',
      teacherId: 't-1',
      active: true,
    },
    run: (prisma, body) => new ClassGroupsService(prisma).create(body),
  },
  {
    name: 'schools.update',
    write: 'school.update',
    fields: {
      name: 'N',
      shortName: 'n',
      logo: 'schools/sc-1/logo-1700000000000.png',
      address: 'a',
      city: 'c',
      state: 's',
      zip: 'z',
      country: 'PA',
      email: 'a@b.c',
      phone: '1',
      website: 'w',
      primaryColor: '#000',
      secondaryColor: null,
      tertiaryColor: null,
      currentYear: 2026,
      schoolYearStartMonth: 3,
      timezone: 'America/Panama',
      gradeGraceDays: 5,
    },
    run: (prisma, body) => new SchoolsService(prisma, config, request).update('sc-1', body),
  },
];

/** `organizationId` is a real field only where the server itself sets it before the service. */
function extraFor(fields: Record<string, unknown>) {
  return { ...EXTRA, ...('organizationId' in fields ? {} : { organizationId: 'org-2' }) };
}

describe("writes take only the record's own fields", () => {
  it.each(CASES)('$name', async ({ fields, added, write, run }) => {
    const { prisma, args } = fakePrisma({ 'student.findMany': [] });

    await run(prisma, { ...extraFor(fields), ...fields } as never);

    expect(args(write).data).toEqual({ ...fields, ...added });
  });

  it.each(CASES)('$name refuses an object where a single value belongs', async ({ fields, run }) => {
    const { prisma, writes } = fakePrisma({ 'student.findMany': [] });
    const [field] = Object.keys(fields);

    await expect(async () => run(prisma, { ...fields, [field]: { set: 'x' } } as never)).rejects.toThrow(
      BadRequestException,
    );
    expect(writes()).toEqual([]);
  });

  it('schools.create takes the organization from the session', async () => {
    const { prisma, args } = fakePrisma({ 'school.findFirst': null });
    const fields = {
      name: 'N',
      shortName: 'n',
      logo: '',
      address: '',
      city: '',
      state: '',
      zip: '',
      country: '',
      email: '',
      phone: '',
      website: '',
      currentYear: 2026,
    };

    await new SchoolsService(prisma, config, request).create({ ...EXTRA, organizationId: 'org-2', ...fields } as never);

    expect(args('school.create').data).toEqual({ ...fields, organizationId: 'org-1', slug: 'n' });
  });

  it('courses.create takes the school and organization from the study plan', async () => {
    const { prisma, args } = fakePrisma({
      'studyPlan.findFirst': { name: 'P', shortName: 'P', schoolId: 'sc-1', school: { organizationId: 'org-1' } },
      'subject.findFirst': { name: 'S', code: 'S' },
      'teacher.findFirst': { id: 't-1' },
      'student.findMany': [],
      'courseEnrollment.findMany': [],
      'course.findUnique': null,
      'course.create': { id: 'c-1', studyPlanId: 'sp-1', schoolId: 'sc-1', organizationId: 'org-1' },
    });
    const fields = {
      name: 'C',
      code: 'C1',
      shortName: 'c',
      color: 'TEAL',
      subjectId: 'su-1',
      studyPlanId: 'sp-1',
      teacherId: 't-1',
    };
    const extra = { ...EXTRA, organizationId: 'org-2', schoolId: 'sc-2', icon: 'x', coverKey: 'k' };

    await new CoursesService(prisma, request).create({ ...extra, ...fields } as never);

    const { gradeBuckets, ...data } = args('course.create').data;
    expect(data).toEqual({ ...fields, organizationId: 'org-1', schoolId: 'sc-1' });
    expect(gradeBuckets).toBeDefined();
  });

  it('courses.update', async () => {
    const { prisma, args } = fakePrisma({ 'course.findFirst': { id: 'c-1' }, 'teacher.findFirst': { id: 't-1' } });
    const fields = { name: 'C', code: 'C1', shortName: 'c', color: null, teacherId: 't-1' };

    await new CoursesService(prisma, request).update('c-1', { ...EXTRA, schoolId: 'sc-2', ...fields } as never);

    expect(args('course.update').data).toEqual(fields);
  });

  const assignment = {
    title: 'T',
    details: 'd',
    type: 'HOMEWORK',
    date: '2026-03-02T12:00:00.000Z',
    requireSubmission: true,
    teacherId: 't-1',
  };
  const groupDates = [{ date: '2026-03-02T12:00:00.000Z', classGroupId: 'g-1' }];

  it('assignments.create, dates included', async () => {
    const { prisma, args } = fakePrisma({ 'course.findUnique': { code: 'MAT' } });
    const service = new AssignmentsService(prisma, { ensureFor: jest.fn() } as never);

    await service.create(
      {
        ...EXTRA,
        grade: { connect: { id: 'gr' } },
        courseId: 'c-1',
        ...assignment,
        groupDates: [{ ...groupDates[0], ...EXTRA }],
      } as never,
      'sc-1',
    );

    const { key, keyNumber, ...data } = args('assignment.create').data;
    expect(data).toEqual({ ...assignment, courseId: 'c-1', schoolId: 'sc-1', dates: { create: groupDates } });
    expect([key, keyNumber]).not.toContain(undefined);
  });

  it('assignments.update, dates included', async () => {
    const { prisma, args } = fakePrisma();
    const service = new AssignmentsService(prisma, { syncCloseTime: jest.fn() } as never);
    const extra = { ...EXTRA, courseId: 'c-2', schoolId: 'sc-2', key: 'X-1', grade: { delete: true } };

    await service.update('a-1', {
      ...extra,
      ...assignment,
      groupDates: [{ ...groupDates[0], classGroup: { create: {} } }],
    } as never);

    expect(args('assignment.update').data).toEqual({ ...assignment, dates: { create: groupDates } });
  });

  it('assignments: every date names its group', async () => {
    const { prisma, writes } = fakePrisma();
    const service = new AssignmentsService(prisma, {} as never);

    await expect(service.update('a-1', { groupDates: [{ date: '2026-03-02' }] } as never)).rejects.toThrow(
      BadRequestException,
    );
    expect(writes()).toEqual([]);
  });

  it('quizzes.create and quizzes.update', async () => {
    const stored = { id: 'q-1', title: 'Old', details: '', courseId: 'c-1', updatedAt: date, questions: [] };
    const { prisma, args } = fakePrisma({
      'course.findFirst': { id: 'c-1', organizationId: 'org-1', teacherId: 't-1' },
      'quiz.create': { id: 'q-1' },
      'quiz.updateMany': { count: 1 },
      'quiz.findFirst': {
        ...stored,
        course: { id: 'c-1', name: 'C', teacherId: 't-1', school: { timezone: 'UTC' } },
        schedules: [],
        attempts: [],
        _count: { attempts: 0 },
      },
      'classGroup.findMany': [],
    });
    const service = new QuizzesService(prisma);
    const admin = { userId: 'u-a', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: [] };
    const extra = { ...EXTRA, teacherId: 't-x', schedules: { create: {} }, attempts: { deleteMany: {} } };
    const fields = { title: 'Q', details: 'd', timeLimitMinutes: 30 };
    const relations = { course: { connect: { id: 'c-1' } }, teacher: { connect: { id: 't-1' } } };

    await service.create(admin, { ...extra, ...fields, courseId: 'c-1' } as never);
    await service.update(admin, 'q-1', { ...extra, ...fields, courseId: 'c-1' } as never);

    expect(args('quiz.create').data).toEqual({
      ...fields,
      ...relations,
      organization: { connect: { id: 'org-1' } },
      questions: { create: [] },
    });
    expect(args('quiz.update').data).toEqual({ ...fields, ...relations });
    expect(args('quiz.updateMany').data).toEqual({ updatedAt: expect.anything() });
  });

  it('quizzes.schedule writes each group’s times and nothing else that was sent', async () => {
    const question = { type: 'TEXT', question: '<p>a</p>', points: 1, options: [] };
    const { prisma, args } = fakePrisma({
      'quiz.updateMany': { count: 1 },
      'quiz.findFirst': {
        id: 'q-1',
        title: 'Q',
        details: '',
        organizationId: 'org-1',
        courseId: 'c-1',
        updatedAt: date,
        course: { id: 'c-1', name: 'C', teacherId: 't-1', studyPlanId: 'p-1', school: { timezone: 'UTC' } },
        questions: [question],
        schedules: [],
        attempts: [],
        _count: { attempts: 0 },
      },
      'classGroup.count': 1,
      'classGroup.findMany': [],
      'quizSchedule.upsert': { id: 'sch-1' },
      'student.findMany': [],
    });
    const service = new QuizzesService(prisma, { now: () => new Date('2027-01-01T00:00:00Z') });
    const admin = { userId: 'u-a', role: 'ORG_ADMIN', organizationId: 'org-1', permissions: [] };

    await service.schedule(admin, 'q-1', {
      ...EXTRA,
      quizId: 'q-x',
      classGroupIds: ['g-1'],
      opensAt: '2027-01-02T08:00',
      closesAt: '2027-01-02T09:00',
    } as never);

    const times = { opensAt: new Date('2027-01-02T08:00:00Z'), closesAt: new Date('2027-01-02T09:00:00Z') };
    expect(args('quizSchedule.upsert')).toEqual({
      where: { quizId_classGroupId: { quizId: 'q-1', classGroupId: 'g-1' } },
      create: { quizId: 'q-1', classGroupId: 'g-1', ...times },
      update: times,
      select: { id: true },
    });
  });

  it('teachers.update writes the teacher columns and the private record', async () => {
    const { prisma, args } = fakePrisma({
      'teacher.findUnique': { organizationId: 'org-1', userId: 'u-t', user: { roleId: 'r-1' } },
      'teacher.count': 0,
      'teacher.findFirst': null,
      'teacher.update': { user: null },
    });
    const columns = {
      firstName: 'A',
      middleName: 'B',
      fatherName: 'C',
      motherName: 'D',
      gender: 'FEMALE',
      title: null,
      employeeCode: null,
      bio: 'x',
      teacherSince: 2000,
      hiredAt: date,
      officeHours: null,
      acceptsParentMessages: false,
    };
    const personal = { documentId: '1', birthDate: date, address: 'a', phoneNumber: '2', personalEmail: 'a@b.c' };
    const extra = {
      ...EXTRA,
      photoKey: 'k',
      courses: { connect: [] },
      subjects: { set: [] },
      private: { delete: true },
    };

    await new TeachersService(prisma, request).update('t-1', { ...extra, ...columns, ...personal } as never, user);

    expect(args('teacher.update').data).toEqual({ ...columns, private: { update: personal } });
  });

  it('teachers.create writes only the form fields', async () => {
    const { prisma, args } = fakePrisma({
      'role.findFirstOrThrow': { id: 'r-t', name: 'TEACHER', organizationId: null, permissions: [] },
      'user.findUnique': null,
      'user.create': { id: 'u-new' },
      'teacher.create': { id: 't-new' },
    });
    const columns = { firstName: 'A', fatherName: 'C', gender: 'FEMALE', organizationId: 'org-1', bio: 'x' };
    const extra = { ...EXTRA, photoKey: 'k', courses: { connect: [] } };

    await new TeachersService(prisma, request).create({
      ...extra,
      ...columns,
      documentId: '1',
      email: 't@example.com',
    } as never);

    expect(args('teacher.create').data).toEqual({
      ...columns,
      middleName: undefined,
      motherName: undefined,
      userId: 'u-new',
      private: { create: { documentId: '1' } },
    });
  });
});

describe('ids in the body stay in the organization', () => {
  const parents = (answers: Record<string, unknown>) => {
    const fake = fakePrisma(answers);
    return { ...fake, service: new ParentsService(fake.prisma, request) };
  };
  const profile = {
    firstName: 'A',
    middleName: '',
    fatherName: 'B',
    motherName: '',
    documentId: '1',
    phone: '2',
    email: 'a@b.c',
    relationship: 'Madre',
    occupation: '',
    workPhone: '',
    address: '',
  };

  it('parents.create and update write the profile fields, in the session organization', async () => {
    const { service, args } = parents({
      'parent.findFirst': { id: 'p-1' },
      'student.count': 1,
      'student.findFirst': null,
    });

    await service.create({ ...EXTRA, ...profile, organizationId: 'org-2', studentIds: ['s-1'] } as never);
    await service.update('p-1', { ...EXTRA, ...profile, students: { set: [] } } as never);

    expect(args('parent.create').data).toEqual({
      ...profile,
      organizationId: 'org-1',
      householdId: undefined,
      students: { connect: [{ id: 's-1' }] },
    });
    expect(args('parent.update').data).toEqual(profile);
    expect(args('student.count').where).toEqual({ id: { in: ['s-1'] }, organizationId: 'org-1' });
  });

  it('parents: 404 for a student of another organization, and nothing is written', async () => {
    const { service, writes } = parents({ 'parent.findFirst': { id: 'p-1' }, 'student.count': 1 });

    await expect(service.create({ ...profile, studentIds: ['s-1', 's-other'] } as never)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.update('p-1', { studentIds: ['s-1', 's-other'] } as never)).rejects.toThrow(NotFoundException);
    expect(writes()).toEqual([]);
  });

  it('parents: 404 for a parent of another organization on update and remove', async () => {
    const { service, args, writes } = parents({ 'parent.findFirst': null });

    await expect(service.update('p-other', { firstName: 'A' } as never)).rejects.toThrow(NotFoundException);
    await expect(service.remove('p-other')).rejects.toThrow(NotFoundException);
    expect(args('parent.findFirst').where).toEqual({ id: 'p-other', organizationId: 'org-1' });
    expect(writes()).toEqual([]);
  });

  it('parents.remove deletes a parent of the organization', async () => {
    const { service, args } = parents({ 'parent.findFirst': { id: 'p-1' } });

    await service.remove('p-1');

    expect(args('parent.delete').where).toEqual({ id: 'p-1' });
  });

  it('students: 404 for a guardian of another organization', async () => {
    const { prisma, writes } = fakePrisma({
      'student.findUnique': { organizationId: 'org-1' },
      'parent.count': 0,
    });
    const service = new StudentsService(prisma, {} as never, request) as any;
    service.resolveAccess = async () => ({ row: 'admin', sections: { supports: 'edit', household: 'edit' } });

    await expect(service.update('st-1', { parentIds: ['p-other'] })).rejects.toThrow(NotFoundException);
    expect(writes()).toEqual([]);
  });

  const habits = (answers: Record<string, unknown>, organizationId = 'org-1') => {
    const fake = fakePrisma({ 'classGroup.findUnique': { organizationId, schoolId: 'sc-1' }, ...answers });
    return {
      ...fake,
      service: new HabitEvaluationsService(fake.prisma, { user: { ...user, role: 'ADMIN' } } as never),
    };
  };

  it("habit evaluations: 403 for another organization's group, admins included", async () => {
    const { service, writes } = habits({}, 'org-2');

    await expect(service.save({ classGroupId: 'g-1', studentEvaluations: [] } as never)).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.findByGroup('g-1', 'per-1')).rejects.toMatchObject({ status: 403 });
    expect(writes()).toEqual([]);
  });

  it('habit evaluations: 404 for a student of another organization', async () => {
    const { service, writes } = habits({
      'teacher.findUnique': { id: 't-1' },
      'period.findFirst': { id: 'per-1', schoolId: null, year: 2026 },
      'period.findUnique': { id: 'per-1', schoolId: null, year: 2026 },
      'period.count': 0,
      'habitMetric.findFirst': { id: 'h-1', schoolId: null },
      'habitMetric.findUnique': { id: 'h-1', schoolId: null },
      'habitMetric.count': 0,
      'student.count': 0,
    });
    const input = {
      classGroupId: 'g-1',
      periodId: 'per-1',
      habitMetricId: 'h-1',
      studentEvaluations: [{ studentId: 's-other', value: 'X' }],
    };

    await expect(service.save(input as never)).rejects.toThrow('Estudiante no encontrado');
    expect(writes()).toEqual([]);
  });
});

describe('lookups need a non-empty text', () => {
  const NOT_TEXT: [string, unknown][] = [
    ['missing', undefined],
    ['empty', ''],
    ['an object', { not: '' }],
    ['a list', ['a', 'b']],
  ];
  const LOOKUPS: [string, (prisma: any, value: any) => unknown][] = [
    ['files download fileId', (p, v) => new FilesService(p, config, request).createDownloadUrl({ fileId: v })],
    ['files upload courseId', (p, v) => new FilesService(p, config, request).createUploadUrl({ courseId: v } as never)],
    [
      'files course list courseId',
      (p, v) => new FilesService(p, config, request).findByCourse({ courseId: v } as never),
    ],
    ['files share fileId', (p, v) => new FilesService(p, config, request).share({ fileId: v, targetId: 'x' } as never)],
    [
      'files share targetId',
      (p, v) => new FilesService(p, config, request).updateShare({ fileId: 'f', targetId: v } as never),
    ],
    [
      'files unshare targetId',
      (p, v) => new FilesService(p, config, request).removeShare({ fileId: 'f', targetId: v } as never),
    ],
    ['attendance list courseId', (p, v) => new AttendanceService(p, request, {} as never).findAll({ courseId: v })],
    ['attendance count courseId', (p, v) => new AttendanceService(p, request, {} as never).count({ courseId: v })],
    [
      'attendance students classGroupId',
      (p, v) => new AttendanceService(p, request, {} as never).getStudentsForAttendance('c', v),
    ],
    [
      'attendance session classGroupId',
      (p, v) =>
        new AttendanceService(p, request, {} as never).create({ courseId: 'c', classGroupId: v, records: [] } as never),
    ],
    ['attendance record id', (p, v) => new AttendanceService(p, request, {} as never).updateRecord({ id: v } as never)],
    [
      'attendance batch id',
      (p, v) => new AttendanceService(p, request, {} as never).updateManyRecords([{ id: v } as never]),
    ],
    ['store cart schoolId', (p, v) => new StoreService(p, request).clearCart(v)],
    ['school logo key', (p, v) => new SchoolsService(p, config, request).updateLogo('sc-1', v)],
    [
      'school logo upload schoolId',
      (p, v) => new SchoolsService(p, config, request).createLogoUploadUrl({ schoolId: v, mimeType: 'image/png' }),
    ],
  ];

  describe.each(LOOKUPS)('%s', (_name, run) => {
    it.each(NOT_TEXT)('answers 400 and runs no query when it is %s', async (_label, value) => {
      const { prisma, args, writes } = fakePrisma();

      await expect(async () => run(prisma, value)).rejects.toThrow(BadRequestException);
      expect(writes()).toEqual([]);
      expect(args('file.findFirst')).toBeUndefined();
      expect(args('course.findFirst')).toBeUndefined();
    });
  });
});
