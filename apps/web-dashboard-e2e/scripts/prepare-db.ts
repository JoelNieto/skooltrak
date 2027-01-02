/**
 * Rebuilds the isolated e2e database from migrations and seeds the known dataset in
 * `src/support/fixtures.ts`. Wipes the target database; `e2eDatabaseUrl()` refuses any database
 * whose name does not contain "e2e".
 *
 *   bun apps/web-dashboard-e2e/scripts/prepare-db.ts
 */
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { execFileSync } from 'child_process';
import { createHash, randomUUID } from 'crypto';
import { resolve } from 'path';
import { Prisma, PrismaClient } from '@generated/prisma';
import { notificationContent } from '@/shared/notification-texts';
import { data, E2E_PASSWORD, personas } from '../src/support/fixtures';
import { assertE2eDatabase, e2eDatabaseUrl } from './e2e-env';

const workspaceRoot = resolve(__dirname, '../../..');

function run(cmd: string, args: string[], databaseUrl: string) {
  execFileSync(cmd, args, {
    cwd: workspaceRoot,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
}

async function seedFixtures(databaseUrl: string) {
  assertE2eDatabase(databaseUrl);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  try {
    const passwordHash = await bcrypt.hash(E2E_PASSWORD, 10);
    const roleId = async (name: string) =>
      (await prisma.role.findFirstOrThrow({ where: { name, organizationId: null }, select: { id: true } })).id;

    const org = await prisma.organization.create({
      data: { name: data.organization, description: 'Datos de prueba e2e', onboardingCompleted: true },
    });

    const school = await prisma.school.create({
      data: {
        organizationId: org.id,
        name: data.school,
        slug: data.store.slug,
        shortName: 'E2E',
        logo: '',
        address: 'Calle 1',
        city: 'Ciudad',
        state: 'Estado',
        zip: '0000',
        country: 'PA',
        email: 'colegio@skooltrak.test',
        phone: '000-0000',
        website: 'https://skooltrak.test',
        currentYear: new Date().getFullYear(),
      },
    });

    const users = {} as Record<keyof typeof personas, { userId: string; teacherId?: string }>;
    for (const [key, p] of Object.entries(personas) as [keyof typeof personas, (typeof personas)[keyof typeof personas]][]) {
      const user = await prisma.user.create({
        data: {
          email: p.email,
          name: `${p.firstName} ${p.lastName}`,
          firstName: p.firstName,
          lastName: p.lastName,
          password: passwordHash,
          emailVerified: true,
          roleId: await roleId(p.role),
          organizationId: org.id,
          onboardingStep: 'completed',
        },
      });
      await prisma.account.create({
        data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
      });
      await prisma.member.create({
        data: { id: randomUUID(), organizationId: org.id, userId: user.id, role: p.role === 'ORG_ADMIN' ? 'owner' : 'member' },
      });

      let teacherId: string | undefined;
      // `bilingual` has no teacher record on purpose (see fixtures.ts).
      if (p.role === 'TEACHER' && key !== 'bilingual') {
        const teacher = await prisma.teacher.create({
          data: {
            userId: user.id,
            organizationId: org.id,
            firstName: p.firstName,
            middleName: '',
            fatherName: p.lastName,
            motherName: '',
            gender: 'FEMALE',
            private: { create: { documentId: `E2E-${key}`, birthDate: new Date('1985-01-01') } },
          },
        });
        teacherId = teacher.id;
      }
      users[key] = { userId: user.id, teacherId };
    }

    const pending = data.pendingInvitee;
    await prisma.user.create({
      data: {
        ...pending,
        name: `${pending.firstName} ${pending.lastName}`,
        password: '',
        emailVerified: false,
        roleId: await roleId('STUDENT'),
      },
    });

    // LOC-001-S05: this one sets its password and signs in, so it has the credential account every real
    // invitation creates, with a placeholder password.
    const languagePending = data.signedOutLanguage.pendingInvitee;
    const invited = await prisma.user.create({
      data: {
        ...languagePending,
        name: `${languagePending.firstName} ${languagePending.lastName}`,
        password: '',
        emailVerified: false,
        roleId: await roleId('STUDENT'),
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: invited.id, providerId: 'credential', userId: invited.id, password: '' },
    });

    // The setup wizard: as sign-up leaves an account, so it can sign in and create its school.
    const { founder } = data.setupWizard;
    const founderUser = await prisma.user.create({
      data: {
        ...founder,
        name: `${founder.firstName} ${founder.lastName}`,
        password: passwordHash,
        emailVerified: true,
        onboardingStep: 'choose-path',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: founderUser.id, providerId: 'credential', userId: founderUser.id, password: passwordHash },
    });

    // LOC-001-S07: the recipients of `src/auth/email-language.spec.ts`, away from the other specs' counts.
    const emails = data.accountEmails;
    const spanishSchool = await prisma.organization.create({
      data: { name: emails.spanishOrganization, slug: 'colegio-correos-e2e', description: '', onboardingCompleted: true },
    });
    const englishSchool = await prisma.organization.create({
      data: {
        name: emails.englishOrganization,
        slug: 'night-school-e2e',
        description: '',
        onboardingCompleted: true,
        defaultLanguage: 'en',
      },
    });
    for (const [person, organizationId, account] of [
      [emails.englishReader, spanishSchool.id, { emailVerified: true, language: 'en' }],
      [emails.pendingInvitee, englishSchool.id, { emailVerified: false }],
    ] as const) {
      await prisma.user.create({
        data: {
          ...person,
          ...account,
          name: `${person.firstName} ${person.lastName}`,
          password: '',
          roleId: await roleId('STUDENT'),
          organizationId,
        },
      });
    }

    const degree = await prisma.degree.create({
      data: { name: data.finance.degree, shortName: 'PRE', schoolId: school.id },
    });
    const plan = (name: string, level: number) =>
      prisma.studyPlan.create({
        data: { name, shortName: name, level, description: name, degreeId: degree.id, schoolId: school.id },
      });
    const seventh = await plan(data.studyPlans.seventh, 7);
    const eighth = await plan(data.studyPlans.eighth, 8);

    const subject = (name: string, code: string, area?: string) =>
      prisma.subject.create({ data: { organizationId: org.id, name, code, area } });
    // ACA-002-S02: two areas; Historia (below) has none, so it is "Otras".
    const math = await subject(data.subjects.teacherOwn, 'MAT', data.courseFilters.areas.math);
    const science = await subject(data.subjects.otherTeachers, 'CIE', data.courseFilters.areas.science);

    const teacherCourse = await prisma.course.create({
      data: {
        ...data.courses.teacherOwn,
        shortName: 'MAT7',
        organizationId: org.id,
        schoolId: school.id,
        subjectId: math.id,
        studyPlanId: seventh.id,
        teacherId: users.teacher.teacherId,
      },
    });
    const otherTeachersCourse = await prisma.course.create({
      data: {
        ...data.courses.otherTeachers,
        shortName: 'CIE8',
        organizationId: org.id,
        schoolId: school.id,
        subjectId: science.id,
        studyPlanId: eighth.id,
        teacherId: users.otherTeacher.teacherId,
      },
    });

    // ACA-004-S01: a draft of the teacher's, and one of a course they don't teach.
    for (const [quiz, course, teacherId] of [
      [data.quizzes.teacherOwn, teacherCourse, users.teacher.teacherId],
      [data.quizzes.otherTeachers, otherTeachersCourse, users.otherTeacher.teacherId],
    ] as const) {
      await prisma.quiz.create({
        data: {
          id: quiz.id,
          title: quiz.title,
          details: `<p>${quiz.details}</p>`,
          organizationId: org.id,
          courseId: course.id,
          teacherId,
          questions: {
            create: {
              type: 'SINGLE_CHOICE',
              question: `<p>${quiz.question}</p>`,
              points: quiz.points,
              position: 0,
              options: {
                create: quiz.options.map((option, position) => ({ option, position, isCorrect: position === 0 })),
              },
            },
          },
        },
      });
    }

    // ACA-002: a second grade with one plan and one course that has no teacher.
    const secondaryDegree = await prisma.degree.create({
      data: { name: data.courseFilters.degree, shortName: 'SEC', schoolId: school.id },
    });
    const tenth = await prisma.studyPlan.create({
      data: {
        name: data.courseFilters.studyPlan,
        shortName: data.courseFilters.studyPlan,
        level: 10,
        description: data.courseFilters.studyPlan,
        degreeId: secondaryDegree.id,
        schoolId: school.id,
      },
    });
    const history = await subject(data.courseFilters.subject, 'HIS');
    await prisma.course.create({
      data: {
        ...data.courseFilters.course,
        shortName: 'HIS10',
        organizationId: org.id,
        schoolId: school.id,
        subjectId: history.id,
        studyPlanId: tenth.id,
      },
    });

    const relatedGroup = await prisma.classGroup.create({
      data: {
        name: data.classGroups.related,
        organizationId: org.id,
        schoolId: school.id,
        studyPlanId: seventh.id,
        active: true,
      },
    });
    const homeroomOnlyGroup = await prisma.classGroup.create({
      data: {
        name: data.classGroups.homeroomOnly,
        organizationId: org.id,
        schoolId: school.id,
        studyPlanId: eighth.id,
        active: true,
        teacherId: users.teacher.teacherId, // homeroom only
      },
    });

    // HOM-001-S01: students to take attendance for, and slots on every weekday.
    // Every student belongs to a household (PPL-002 BR .4); the related students are one family.
    const household = await prisma.household.create({
      data: { organizationId: org.id, name: 'Familia E2E', address: 'Calle 1', phone: '000-0000' },
    });
    const relatedStudentIds: string[] = [];
    for (const [i, firstName] of data.relatedStudents.entries()) {
      const student = await prisma.student.create({
        data: {
          firstName,
          middleName: '',
          fatherName: 'E2E',
          motherName: '',
          studentCode: `ALU-2026-${String(i + 1).padStart(4, '0')}`,
          documentId: `E2E-STU-${i + 1}`,
          organizationId: org.id,
          schoolId: school.id,
          classGroupId: relatedGroup.id,
          birthDate: new Date('2013-05-01'),
          gender: i % 2 ? 'MALE' : 'FEMALE',
          householdId: household.id,
          phone: '000-0000',
          courseEnrollments: { create: { courseId: teacherCourse.id, source: 'PLAN' } },
        },
      });
      relatedStudentIds.push(student.id);
    }
    const weekdays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
    await prisma.classGroupWeeklySchedule.createMany({
      data: weekdays.flatMap((weekday) => [
        { weekday, classGroupId: relatedGroup.id, courseId: teacherCourse.id, location: 'Aula 7', ...data.schedule.early },
        { weekday, classGroupId: relatedGroup.id, courseId: teacherCourse.id, location: 'Aula 7', ...data.schedule.late },
        {
          weekday,
          classGroupId: homeroomOnlyGroup.id,
          courseId: otherTeachersCourse.id,
          location: 'Aula 8',
          ...data.schedule.early,
        },
      ]),
    });

    // HOM-001-S02: a current period closing soon, an incomplete unpublished grade, and a submission to review.
    const day = 86_400_000;
    const now = Date.now();
    const period = await prisma.period.create({
      data: {
        name: data.period.name,
        shortName: 'PE2E',
        year: new Date().getFullYear(),
        startDate: new Date(now - 30 * day),
        endDate: new Date(now + data.period.closesInDays * day),
      },
    });
    // ASM-002-S01: an earlier period whose grading deadline has passed (En revisión).
    await prisma.period.create({
      data: {
        name: data.reviewPeriod.name,
        shortName: 'PE2EV',
        year: new Date().getFullYear(),
        startDate: new Date(now - (data.reviewPeriod.endedDaysAgo + 30) * day),
        endDate: new Date(now - data.reviewPeriod.endedDaysAgo * day),
      },
    });
    // ASM-002-S02: a period that ended 10 days ago, which the admin closes and reopens.
    await prisma.period.create({
      data: {
        name: data.closablePeriod.name,
        shortName: 'PE2EC',
        year: new Date().getFullYear(),
        startDate: new Date(now - (data.closablePeriod.endedDaysAgo + 19) * day),
        endDate: new Date(now - data.closablePeriod.endedDaysAgo * day),
      },
    });
    const bucket = await prisma.gradeBucket.create({
      data: { name: data.grade.bucket, weight: 100, courseId: teacherCourse.id },
    });
    const grade = await prisma.grade.create({
      data: {
        title: data.grade.title,
        courseId: teacherCourse.id,
        bucketId: bucket.id,
        periodId: period.id,
        date: new Date(now - day),
        published: false,
      },
    });
    await prisma.studentGrade.create({ data: { gradeId: grade.id, studentId: relatedStudentIds[0], score: 4.5 } });

    // ACA-003: numbers the key like AssignmentsService.create does (course code, counted per school and prefix).
    const nextKey = async (course: { code: string }) => {
      const prefix = course.code.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'T';
      const { last } = await prisma.assignmentKeySequence.upsert({
        where: { schoolId_prefix: { schoolId: school.id, prefix } },
        create: { schoolId: school.id, prefix, last: 1 },
        update: { last: { increment: 1 } },
      });
      return { key: `${prefix}-${last}`, keyNumber: last };
    };
    const seededKeys: Record<string, string> = {};

    const assignment = await prisma.assignment.create({
      data: {
        ...(await nextKey(teacherCourse)),
        title: data.assignment.title,
        details: 'Entrega de prueba',
        type: 'PROJECT',
        date: new Date(now),
        requireSubmission: true,
        schoolId: school.id,
        courseId: teacherCourse.id,
        teacherId: users.teacher.teacherId,
        dates: { create: { classGroupId: relatedGroup.id, date: new Date(now) } },
      },
    });
    seededKeys['project'] = assignment.key;
    const file = await prisma.file.create({
      data: {
        organizationId: org.id,
        ownerId: users.admin.userId,
        name: 'proyecto.pdf',
        mimeType: 'application/pdf',
        size: 1024,
        storageKey: 'e2e/proyecto.pdf',
      },
    });
    await prisma.assignmentSubmission.create({
      data: { assignmentId: assignment.id, studentId: relatedStudentIds[0], fileId: file.id },
    });

    // HOM-001-S03: a grade metric on the 7° plan, a published low grade, and a parent waiting for an answer.
    const metric = await prisma.gradeMetric.create({ data: data.metric });
    await prisma.studyPlan.update({ where: { id: seventh.id }, data: { gradeMetricId: metric.id } });
    // The 10° plan (ACA-002) has the scale too, so only the 8° plan stays "sin escala" (HOM-001.24).
    await prisma.studyPlan.update({ where: { id: tenth.id }, data: { gradeMetricId: metric.id } });
    const publishedGrade = await prisma.grade.create({
      data: {
        title: data.publishedGrade.title,
        courseId: teacherCourse.id,
        bucketId: bucket.id,
        periodId: period.id,
        date: new Date(now - 2 * day),
        published: true,
      },
    });
    await prisma.studentGrade.createMany({
      data: data.publishedScores.map((score, i) => ({ gradeId: publishedGrade.id, studentId: relatedStudentIds[i], score })),
    });

    const guardian = await prisma.parent.create({
      data: {
        firstName: personas.parent.firstName,
        fatherName: personas.parent.lastName,
        documentId: 'E2E-PAR-1',
        phone: '000-0000',
        email: personas.parent.email,
        relationship: 'Madre',
        organizationId: org.id,
        userId: users.parent.userId,
        students: { connect: [{ id: relatedStudentIds[0] }, { id: relatedStudentIds[1] }] },
      },
    });
    // COM-003: the teacher's direct conversation with the guardian about the first related student,
    // last written by the parent (HOM-001-S03 family message; parent home later).
    await prisma.directConversation.create({
      data: {
        organizationId: org.id,
        staffUserId: users.teacher.userId,
        parentUserId: users.parent.userId,
        studentId: relatedStudentIds[0],
        lastMessageAt: new Date(now - 3_600_000),
        staffLastReadAt: new Date(now - 3 * day),
        messages: {
          create: [
            { senderId: users.teacher.userId, body: 'Buenos días, le escribo por el taller.', createdAt: new Date(now - 3 * day) },
            { senderId: users.parent.userId, body: data.familyThread.parentMessage, createdAt: new Date(now - 3_600_000) },
          ],
        },
      },
    });
    console.log(`  guardian ${guardian.id} linked to the first related student`);

    // FIN-001: Ana and Beto share the guardian, so one family account; Carla has her own. (The API
    // would create these on the first finance read; seeding them lets the charges below exist.)
    const familyAccount = await prisma.familyAccount.create({
      data: {
        organizationId: org.id,
        schoolId: school.id,
        number: 1,
        students: {
          create: [
            { studentId: relatedStudentIds[0], schoolId: school.id },
            { studentId: relatedStudentIds[1], schoolId: school.id },
          ],
        },
      },
    });
    const soloAccount = await prisma.familyAccount.create({
      data: {
        organizationId: org.id,
        schoolId: school.id,
        number: 2,
        students: { create: [{ studentId: relatedStudentIds[2], schoolId: school.id }] },
      },
    });
    const utcDay = (offsetDays: number) => {
      const d = new Date(now + offsetDays * day);
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    };

    // HOM-001-S06: a charge of the first related student due soon.
    await prisma.charge.create({
      data: {
        organizationId: org.id,
        schoolId: school.id,
        accountId: familyAccount.id,
        year: new Date().getFullYear(),
        studentId: relatedStudentIds[0],
        grossAmount: data.charge.amount,
        netAmount: data.charge.amount,
        dueDate: utcDay(data.charge.inDays),
        description: data.charge.description,
      },
    });

    // HOM-001-S08: what the school admin must attend to.
    const applicant = await prisma.user.create({
      data: {
        email: data.admin.applicant.email,
        name: `${data.admin.applicant.firstName} ${data.admin.applicant.lastName}`,
        firstName: data.admin.applicant.firstName,
        lastName: data.admin.applicant.lastName,
        password: passwordHash,
        emailVerified: true,
      },
    });
    await prisma.joinRequest.create({ data: { userId: applicant.id, schoolId: school.id, requestedRole: 'TEACHER' } });
    await prisma.charge.create({
      data: {
        organizationId: org.id,
        schoolId: school.id,
        accountId: soloAccount.id,
        year: new Date().getFullYear(),
        studentId: relatedStudentIds[2],
        grossAmount: data.admin.overdueCharge.amount,
        netAmount: data.admin.overdueCharge.amount,
        dueDate: utcDay(data.admin.overdueCharge.inDays),
        description: data.admin.overdueCharge.description,
      },
    });
    await prisma.importJob.create({
      data: { organizationId: org.id, schoolId: school.id, entityType: 'STUDENT', status: 'FAILED', totalRows: 10, errorCount: 3 },
    });

    // HOM-001-S04: the student persona is the first related student; work for each status.
    await prisma.student.update({ where: { id: relatedStudentIds[0] }, data: { userId: users.student.userId } });
    for (const [key, w] of Object.entries(data.studentWork)) {
      const otherGroup = key === 'otherGroup';
      const due = new Date(now + w.inDays * day);
      const created = await prisma.assignment.create({
        data: {
          ...(await nextKey(otherGroup ? otherTeachersCourse : teacherCourse)),
          title: w.title,
          details: 'Trabajo de prueba',
          type: w.type,
          date: due,
          requireSubmission: w.requireSubmission,
          schoolId: school.id,
          courseId: otherGroup ? otherTeachersCourse.id : teacherCourse.id,
          teacherId: otherGroup ? users.otherTeacher.teacherId : users.teacher.teacherId,
          dates: { create: { classGroupId: otherGroup ? homeroomOnlyGroup.id : relatedGroup.id, date: due } },
        },
      });
      seededKeys[key] = created.key;
    }
    // The specs name these keys (fixtures.ts); fail here, not in a spec, if the seed order drifts.
    if (JSON.stringify(seededKeys) !== JSON.stringify(data.assignmentKeys)) {
      throw new Error(`Seeded assignment keys ${JSON.stringify(seededKeys)} differ from data.assignmentKeys`);
    }

    // ACA-003-S01: a student of the 8° group only (no course enrollment) who must not see the 7° assignments.
    const outsiderHousehold = await prisma.household.create({
      data: { organizationId: org.id, name: 'Familia Fuera', address: 'Calle 1', phone: '000-0000' },
    });
    await prisma.student.create({
      data: {
        firstName: personas.outsider.firstName,
        middleName: '',
        fatherName: personas.outsider.lastName,
        motherName: '',
        studentCode: 'ALU-2026-0900', // clear of the related students' ALU-2026-0001..
        documentId: 'E2E-STU-OUT',
        organizationId: org.id,
        schoolId: school.id,
        classGroupId: homeroomOnlyGroup.id,
        userId: users.outsider.userId,
        householdId: outsiderHousehold.id,
        birthDate: new Date('2012-05-01'),
        gender: 'MALE',
        phone: '000-0000',
      },
    });

    await seedStore(prisma, school.id, users.parent.userId);
    // Last of the main organization's schools, so `GET /api/v1/schools` still lists "Colegio E2E" first.
    await prisma.school.create({
      data: {
        organizationId: org.id,
        name: data.store.annex.name,
        shortName: data.store.annex.shortName,
        slug: data.store.annex.slug,
        logo: '',
        address: 'Calle 3',
        city: 'Ciudad',
        state: 'Estado',
        zip: '0000',
        country: 'PA',
        email: 'anexo@skooltrak.test',
        phone: '000-0000',
        website: 'https://skooltrak.test',
        currentYear: new Date().getFullYear(),
      },
    });

    await seedOrgInvitation(prisma, passwordHash, roleId);
    await seedGuardian(prisma, passwordHash, roleId, data.multiSchoolGuardian, 'MOB');
    await seedGuardian(prisma, passwordHash, roleId, data.leavingGuardian, 'DEL');
    await seedLanguageOrganization(prisma, passwordHash, roleId);
    await seedGradeEmailOrganization(prisma, passwordHash, roleId);
    await seedGuardian(prisma, passwordHash, roleId, data.notificationReader, 'NOT');
    await seedNotificationsToRead(prisma);
    await seedGuardian(prisma, passwordHash, roleId, data.englishFamily, 'ENF');
    await seedEnglishFamily(prisma);
    await seedEnglishStudent(prisma, passwordHash, roleId);
    await seedEnglishOnboarding(prisma, passwordHash);
    await seedEnglishMessages(prisma, passwordHash, roleId);
    await seedEnglishFinances(prisma, passwordHash, roleId);
    await seedEnglishStore(prisma, passwordHash, roleId);
    await seedEnglishGradebook(prisma, passwordHash, roleId);
    await seedEnglishSchedule(prisma, passwordHash, roleId);

    console.log(`✓ Seeded e2e fixtures (org ${org.id})`);
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * STO-001-S01: an open store with Polo E2E (size M, 3 units), since S04 two open orders of the guardian (T-0001 and
 * T-0002, Nuevo) and since S13 Gorra E2E (0 units), a hidden product (inactive, 0 units) and four more orders of
 * this month: T-0003 Preparando, T-0004 Listo, T-0005 Entregado (today, paid) and T-0006 Cancelado. They are created
 * in number order, so T-0001 is the oldest; the school's order sequence is at 6. Stock isn't moved by the seed.
 * Since S05 there are two categories: Uniformes (0: Polo and Gorra) and Útiles (1: Medias E2E, hidden, no price, 20
 * units); Bufanda E2E has none.
 */
async function seedStore(prisma: PrismaClient, schoolId: string, parentUserId: string) {
  const {
    product,
    gorra,
    hidden,
    unpriced,
    categories,
    openOrder,
    secondOrder,
    preparingOrder,
    readyOrder,
    deliveredOrder,
    cancelledOrder,
  } = data.store;
  await prisma.storeSettings.create({ data: { schoolId, status: 'OPEN', orderSequence: data.store.orderSequence } });
  const uniformes = await prisma.storeCategory.create({
    data: { schoolId, name: categories.uniformes, sortOrder: 0 },
  });
  const utiles = await prisma.storeCategory.create({ data: { schoolId, name: categories.utiles, sortOrder: 1 } });
  const seededAt = new Date();
  const created = await prisma.storeProduct.create({
    data: {
      schoolId,
      categoryId: uniformes.id,
      name: product.name,
      price: product.price,
      firstVisibleAt: seededAt,
      variants: { create: [{ label: product.size, stock: product.stock, sortOrder: 0 }] },
    },
    include: { variants: true },
  });
  for (const extra of [
    { ...gorra, active: true, categoryId: uniformes.id },
    { ...hidden, active: false, categoryId: null },
    { ...unpriced, active: false, categoryId: utiles.id },
  ]) {
    await prisma.storeProduct.create({
      data: {
        schoolId,
        categoryId: extra.categoryId,
        name: extra.name,
        price: extra.price,
        active: extra.active,
        firstVisibleAt: extra.active ? seededAt : null,
        variants: { create: [{ label: extra.size, stock: extra.stock, sortOrder: 0 }] },
      },
    });
  }
  const variant = created.variants[0];
  const now = new Date();
  const orders = [
    { order: openOrder, status: 'PENDING' },
    { order: secondOrder, status: 'PENDING' },
    { order: preparingOrder, status: 'PROCESSING' },
    { order: readyOrder, status: 'READY', readyAt: now },
    { order: deliveredOrder, status: 'DELIVERED', paymentStatus: 'PAID', readyAt: now, deliveredAt: now },
    { order: cancelledOrder, status: 'CANCELLED', cancelledAt: now, cancelReason: cancelledOrder.reason },
  ] satisfies ({ order: { quantity: number; number: number; pickupCode: string } } & Partial<
    Pick<
      Prisma.StoreOrderUncheckedCreateInput,
      'status' | 'paymentStatus' | 'readyAt' | 'deliveredAt' | 'cancelledAt' | 'cancelReason'
    >
  >)[];
  // One at a time, so the creation times follow the order numbers (T-0001 is the oldest open order).
  for (const { order, ...fields } of orders) {
    await prisma.storeOrder.create({
      data: {
        ...fields,
        schoolId,
        userId: parentUserId,
        number: order.number,
        pickupCode: order.pickupCode,
        total: product.price * order.quantity,
        items: {
          create: [
            {
              productId: created.id,
              variantId: variant.id,
              variantLabel: variant.label,
              quantity: order.quantity,
              unitPrice: product.price,
            },
          ],
        },
      },
    });
  }
}

type GuardianFixture = {
  email: string;
  firstName: string;
  lastName: string;
  schools: readonly { organization: string; school: string; shortName: string; primaryColor: string; child: string }[];
};

/**
 * A guardian (PARENT) with one child in each of their own organizations, apart from the main one so
 * no other spec's counts change: MOB-001-S02's multi-school guardian, MOB-001-S04's leaving guardian.
 * `tag` keeps document ids and school emails unique.
 */
async function seedGuardian(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
  fx: GuardianFixture,
  tag: string,
) {
  const orgs = [];
  for (const [i, s] of fx.schools.entries()) {
    const organization = await prisma.organization.create({
      data: { name: s.organization, description: 'Datos de prueba e2e (MOB-001)', onboardingCompleted: true },
    });
    const school = await prisma.school.create({
      data: {
        organizationId: organization.id,
        name: s.school,
        shortName: s.shortName,
        logo: '',
        primaryColor: s.primaryColor,
        address: 'Calle 2',
        city: 'Ciudad',
        state: 'Estado',
        zip: '0000',
        country: 'PA',
        email: `colegio-${tag.toLowerCase()}${i}@skooltrak.test`,
        phone: '000-0000',
        website: 'https://skooltrak.test',
        currentYear: new Date().getFullYear(),
      },
    });
    const household = await prisma.household.create({
      data: { organizationId: organization.id, name: `Familia ${fx.lastName}`, address: 'Calle 2', phone: '000-0000' },
    });
    const student = await prisma.student.create({
      data: {
        firstName: s.child,
        middleName: '',
        fatherName: fx.lastName,
        motherName: '',
        studentCode: 'ALU-2026-0001',
        documentId: `E2E-${tag}-${i + 1}`,
        organizationId: organization.id,
        schoolId: school.id,
        birthDate: new Date('2014-03-01'),
        gender: 'FEMALE',
        householdId: household.id,
        phone: '000-0000',
      },
    });
    orgs.push({ organization, student });
  }

  const user = await prisma.user.create({
    data: {
      email: fx.email,
      name: `${fx.firstName} ${fx.lastName}`,
      firstName: fx.firstName,
      lastName: fx.lastName,
      password: passwordHash,
      emailVerified: true,
      roleId: await roleId('PARENT'),
      organizationId: orgs[0].organization.id,
      onboardingStep: 'completed',
    },
  });
  await prisma.account.create({
    data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
  });
  for (const [i, { organization, student }] of orgs.entries()) {
    await prisma.member.create({ data: { id: randomUUID(), organizationId: organization.id, userId: user.id, role: 'member' } });
    await prisma.parent.create({
      data: {
        firstName: fx.firstName,
        fatherName: fx.lastName,
        documentId: `E2E-${tag}-PAR-${i + 1}`,
        phone: '000-0000',
        email: fx.email,
        relationship: 'Madre',
        organizationId: organization.id,
        userId: user.id,
        students: { connect: { id: student.id } },
      },
    });
  }
}

/** LOC-001-S06: notifications saved with their values, and one made before them, with its text only. */
async function seedNotificationsToRead(prisma: PrismaClient) {
  const reader = await prisma.user.findUniqueOrThrow({
    where: { email: data.notificationReader.email },
    select: { id: true, organizationId: true },
  });
  const common = { recipientId: reader.id, organizationId: reader.organizationId };
  await prisma.notification.createMany({
    data: [
      {
        ...common,
        ...notificationContent('GRADE_PUBLISHED', {
          child: 'Nico Lectora',
          score: 4,
          title: 'Ensayo del río',
          subject: 'Ciencias Naturales',
        }),
        createdAt: new Date('2026-12-05T15:00:00Z'),
      },
      {
        ...common,
        ...notificationContent('ATTENDANCE_RECORDED', {
          child: 'Nico Lectora',
          status: 'ABSENT',
          subject: 'Ciencias Naturales',
          date: '2026-12-03',
        }),
        createdAt: new Date('2026-12-03T15:00:00Z'),
      },
      {
        ...common,
        type: 'GRADE_PUBLISHED',
        title: 'Nueva calificación',
        message: 'Nico Lectora obtuvo 3.5 en «Mapa de Panamá» de Ciencias Naturales.',
        createdAt: new Date('2026-11-20T15:00:00Z'),
      },
    ],
  });
}

/** LOC-001-S09: what the English-reading guardian's five screens show (see `data.englishFamily`). */
async function seedEnglishFamily(prisma: PrismaClient) {
  const fx = data.englishFamily;
  const { id: userId, organizationId } = await prisma.user.update({
    where: { email: fx.email },
    data: { language: 'en' },
    select: { id: true, organizationId: true },
  });
  if (!organizationId) throw new Error(`${userId} has no organization`);
  const student = await prisma.student.findFirstOrThrow({
    where: { organizationId },
    select: { id: true, schoolId: true },
  });
  const { schoolId } = student;

  const degree = await prisma.degree.create({ data: { name: 'Lectura', shortName: 'LE', schoolId } });
  const studyPlan = await prisma.studyPlan.create({
    data: { name: 'Lectura', shortName: 'LE', level: 7, description: 'Lectura', degreeId: degree.id, schoolId },
  });
  const subject = await prisma.subject.create({
    data: { organizationId, name: fx.course.subject, code: fx.course.code, area: 'Ciencias' },
  });
  const course = await prisma.course.create({
    data: {
      name: fx.course.name,
      code: fx.course.code,
      shortName: fx.course.code,
      organizationId,
      schoolId,
      subjectId: subject.id,
      studyPlanId: studyPlan.id,
    },
  });
  const classGroup = await prisma.classGroup.create({
    data: { name: fx.group, organizationId, schoolId, studyPlanId: studyPlan.id, active: true },
  });
  await prisma.student.update({
    where: { id: student.id },
    data: { classGroupId: classGroup.id, courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } } },
  });
  await prisma.classGroupWeeklySchedule.createMany({
    data: (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const).map((weekday) => ({
      weekday,
      classGroupId: classGroup.id,
      courseId: course.id,
      location: 'Aula 2',
      startTime: '07:00',
      endTime: '07:45',
    })),
  });

  const account = await prisma.familyAccount.create({
    data: { organizationId, schoolId, number: 1, students: { create: [{ studentId: student.id, schoolId }] } },
  });
  await prisma.charge.create({
    data: {
      organizationId,
      schoolId,
      accountId: account.id,
      studentId: student.id,
      year: new Date().getFullYear(),
      grossAmount: fx.charge.amount,
      netAmount: fx.charge.amount,
      dueDate: new Date(Date.now() - 10 * 86_400_000),
      description: fx.charge.description,
    },
  });
}

/** LOC-001-S10: what the English-reading student's screens show (see `data.englishStudent`). */
async function seedEnglishStudent(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.englishStudent;
  const organization = await prisma.organization.create({
    data: { name: fx.organization, description: 'Datos de prueba e2e (LOC-001)', onboardingCompleted: true },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      shortName: 'CES',
      logo: '',
      address: 'Calle 4',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-estudio@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const schoolId = school.id;
  const user = await prisma.user.create({
    data: {
      email: fx.email,
      name: `${fx.firstName} ${fx.lastName}`,
      firstName: fx.firstName,
      lastName: fx.lastName,
      password: passwordHash,
      emailVerified: true,
      language: 'en',
      roleId: await roleId('STUDENT'),
      organizationId,
      onboardingStep: 'completed',
    },
  });
  await prisma.account.create({
    data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
  });
  await prisma.member.create({ data: { id: randomUUID(), organizationId, userId: user.id, role: 'member' } });

  const degree = await prisma.degree.create({ data: { name: 'Estudio', shortName: 'ES', schoolId } });
  const studyPlan = await prisma.studyPlan.create({
    data: { name: 'Estudio', shortName: 'ES', level: 7, description: 'Estudio', degreeId: degree.id, schoolId },
  });
  // ACA-004-S01: she signs in too, to write quizzes in English for her two courses.
  const teacherUser = await prisma.user.create({
    data: {
      ...fx.teacher,
      name: `${fx.teacher.firstName} ${fx.teacher.lastName}`,
      password: passwordHash,
      emailVerified: true,
      language: 'en',
      roleId: await roleId('TEACHER'),
      organizationId,
      onboardingStep: 'completed',
    },
  });
  await prisma.account.create({
    data: { id: randomUUID(), accountId: teacherUser.id, providerId: 'credential', userId: teacherUser.id, password: passwordHash },
  });
  await prisma.member.create({ data: { id: randomUUID(), organizationId, userId: teacherUser.id, role: 'member' } });
  const teacher = await prisma.teacher.create({
    data: {
      userId: teacherUser.id,
      firstName: fx.teacher.firstName,
      fatherName: fx.teacher.lastName,
      organizationId,
      gender: 'FEMALE',
    },
  });
  // One subject each: a school has one course per subject and study plan.
  const courseOf = async (name: string, code: string, subjectName: string) => {
    const subject = await prisma.subject.create({
      data: { organizationId, name: subjectName, code, area: 'Ciencias' },
    });
    return prisma.course.create({
      data: {
        name,
        code,
        shortName: code,
        organizationId,
        schoolId,
        subjectId: subject.id,
        studyPlanId: studyPlan.id,
        teacherId: teacher.id,
      },
    });
  };
  const course = await courseOf(fx.course.name, fx.course.code, fx.course.subject);
  const hidden = await courseOf(fx.hidden.course, fx.hidden.code, fx.hidden.subject);
  const classGroup = await prisma.classGroup.create({
    data: { name: fx.group, organizationId, schoolId, studyPlanId: studyPlan.id, active: true },
  });
  await prisma.classGroup.create({
    data: { name: fx.otherGroup, organizationId, schoolId, studyPlanId: studyPlan.id, active: true },
  });
  const household = await prisma.household.create({
    data: { organizationId, name: `Familia ${fx.lastName}`, address: 'Calle 4', phone: '000-0000' },
  });
  const student = await prisma.student.create({
    data: {
      firstName: fx.firstName,
      middleName: '',
      fatherName: fx.lastName,
      motherName: '',
      studentCode: 'ALU-2026-0001',
      documentId: 'E2E-ENS-1',
      organizationId,
      schoolId,
      classGroupId: classGroup.id,
      userId: user.id,
      householdId: household.id,
      birthDate: new Date('2013-04-01'),
      gender: 'MALE',
      phone: '000-0000',
      courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } },
    },
  });
  await prisma.classGroupWeeklySchedule.createMany({
    data: (['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const).map((weekday) => ({
      weekday,
      classGroupId: classGroup.id,
      courseId: course.id,
      location: 'Aula 3',
      startTime: '07:00',
      endTime: '07:45',
    })),
  });

  // Due within the hour, so that it is in the week *Asignaciones* opens on.
  const due = new Date(Date.now() + 3_600_000);
  const assignment = (id: string | undefined, courseId: string, title: string, key: string) =>
    prisma.assignment.create({
      data: {
        id,
        key,
        keyNumber: 1,
        title,
        details: fx.assignment.details,
        type: 'HOMEWORK',
        date: due,
        requireSubmission: true,
        schoolId,
        courseId,
        teacherId: teacher.id,
        dates: { create: { classGroupId: classGroup.id, date: due } },
      },
    });
  await assignment(undefined, course.id, fx.assignment.title, fx.assignment.key);
  await assignment(fx.hidden.id, hidden.id, 'Partitura', `${fx.hidden.code}-1`);

  await prisma.quiz.create({
    data: {
      id: fx.quiz.id,
      title: fx.quiz.title,
      details: 'Repaso',
      organizationId,
      courseId: course.id,
      teacherId: teacher.id,
      questions: {
        create: {
          question: fx.quiz.question,
          points: 1,
          position: 0,
          type: 'SINGLE_CHOICE',
          options: { create: { option: fx.quiz.option, position: 0, isCorrect: true } },
        },
      },
    },
  });
  await prisma.attendanceSession.create({
    data: {
      date: new Date(),
      courseId: course.id,
      classGroupId: classGroup.id,
      teacherId: teacher.id,
      organizationId,
      records: { create: { studentId: student.id, status: 'PRESENT', comment: fx.attendanceNote } },
    },
  });
}

/** LOC-001-S02: an organization of its own, with one school, an admin and two teachers. */
async function seedLanguageOrganization(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.languageOrganization;
  const organization = await prisma.organization.create({
    data: { name: fx.organization, description: 'Datos de prueba e2e (LOC-001)', onboardingCompleted: true },
  });
  await prisma.school.create({
    data: {
      organizationId: organization.id,
      name: fx.school,
      shortName: 'CIE2E',
      logo: '',
      address: 'Calle 3',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-idioma@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  for (const { role, ...person } of [fx.admin, fx.teacher, fx.spanishTeacher]) {
    const user = await prisma.user.create({
      data: {
        ...person,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        roleId: await roleId(role),
        organizationId: organization.id,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId: organization.id, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' },
    });
  }
}

/** LOC-001-S08: the recipients of a published grade, in an organization of its own (see `data.gradeEmails`). */
async function seedGradeEmailOrganization(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.gradeEmails;
  const organization = await prisma.organization.create({
    data: { name: fx.organization, description: 'Datos de prueba e2e (LOC-001)', onboardingCompleted: true, defaultLanguage: 'en' },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      shortName: 'GM2E',
      logo: '',
      address: 'Calle 4',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-correos-notas@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });

  const account = async (
    person: { email: string; firstName: string; lastName: string },
    role: 'TEACHER' | 'PARENT' | 'ORG_ADMIN',
    language?: 'es',
  ) => {
    const user = await prisma.user.create({
      data: {
        ...person,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        roleId: await roleId(role),
        organizationId,
        onboardingStep: 'completed',
        language,
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({ data: { id: randomUUID(), organizationId, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' } });
    return user.id;
  };

  await account(fx.admin, 'ORG_ADMIN');
  const teacher = await prisma.teacher.create({
    data: {
      userId: await account(fx.teacher, 'TEACHER'),
      organizationId,
      firstName: fx.teacher.firstName,
      middleName: '',
      fatherName: fx.teacher.lastName,
      motherName: '',
      gender: 'MALE',
      private: { create: { documentId: 'E2E-GRADE-MAIL', birthDate: new Date('1985-01-01') } },
    },
  });
  const degree = await prisma.degree.create({ data: { name: fx.school, shortName: 'GM', schoolId: school.id } });
  const studyPlan = await prisma.studyPlan.create({
    data: { name: fx.school, shortName: 'GM', level: 7, description: fx.school, degreeId: degree.id, schoolId: school.id },
  });
  const subject = await prisma.subject.create({ data: { organizationId, name: fx.course.name, code: fx.course.code } });
  const course = await prisma.course.create({
    data: {
      ...fx.course,
      shortName: fx.course.code,
      organizationId,
      schoolId: school.id,
      subjectId: subject.id,
      studyPlanId: studyPlan.id,
      teacherId: teacher.id,
    },
  });
  await prisma.gradeBucket.create({ data: { name: data.grade.bucket, weight: 100, courseId: course.id } });

  const household = await prisma.household.create({
    data: { organizationId, name: `Familia ${fx.student.lastName}`, address: 'Calle 4', phone: '000-0000' },
  });
  const student = await prisma.student.create({
    data: {
      firstName: fx.student.firstName,
      middleName: '',
      fatherName: fx.student.lastName,
      motherName: '',
      studentCode: 'ALU-2026-0001',
      documentId: 'E2E-GRADE-MAIL-STU',
      organizationId,
      schoolId: school.id,
      birthDate: new Date('2013-05-01'),
      gender: 'FEMALE',
      householdId: household.id,
      phone: '000-0000',
      courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } },
    },
  });

  const spanishUserId = await account(fx.spanishGuardian, 'PARENT', 'es');
  for (const [i, [person, userId]] of ([
    [fx.spanishGuardian, spanishUserId],
    [fx.englishGuardian, undefined],
  ] as const).entries()) {
    await prisma.parent.create({
      data: {
        firstName: person.firstName,
        fatherName: person.lastName,
        documentId: `E2E-GRADE-MAIL-PAR-${i + 1}`,
        phone: '000-0000',
        email: person.email,
        relationship: 'Tutor',
        organizationId,
        userId,
        students: { connect: { id: student.id } },
      },
    });
  }
}

/** IAM-001-S01: an invited organization (no school, ORG_ADMIN role) with a valid and an expired link. */
async function seedOrgInvitation(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.orgInvitation;
  const sysadmin = await prisma.user.create({
    data: {
      email: fx.sysadmin.email,
      name: `${fx.sysadmin.firstName} ${fx.sysadmin.lastName}`,
      firstName: fx.sysadmin.firstName,
      lastName: fx.sysadmin.lastName,
      password: passwordHash,
      emailVerified: true,
      roleId: await roleId('SYSADMIN'),
      onboardingStep: 'completed',
    },
  });
  await prisma.account.create({
    data: { id: randomUUID(), accountId: sysadmin.id, providerId: 'credential', userId: sysadmin.id, password: passwordHash },
  });

  const invited = await prisma.organization.create({
    data: { name: fx.organization, slug: 'instituto-invitado-e2e', description: '', onboardingCompleted: false },
  });
  const permissions = await prisma.permission.findMany({ select: { id: true } });
  await prisma.role.create({
    data: {
      name: 'ORG_ADMIN',
      description: 'Organization Administrator',
      organizationId: invited.id,
      permissions: { connect: permissions },
    },
  });

  const day = 24 * 60 * 60 * 1000;
  const sha256 = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');
  await prisma.organizationInvitation.createMany({
    data: [
      // The valid one is the latest, so the console shows its state for the organization.
      { ...fx.invitee, token: fx.validToken, expiresAt: new Date(Date.now() + 7 * day), createdAt: new Date() },
      {
        ...fx.expiredInvitee,
        token: fx.expiredToken,
        expiresAt: new Date(Date.now() - day),
        createdAt: new Date(Date.now() - 8 * day),
      },
    ].map(({ token, ...row }) => ({
      ...row,
      organizationId: invited.id,
      tokenHash: sha256(token),
      invitedById: sysadmin.id,
      sentAt: new Date(),
      sendAttempts: 1,
    })),
  });

  // LOC-001-S05: an invitation from an organization whose default language is English.
  const english = data.signedOutLanguage;
  const englishOrganization = await prisma.organization.create({
    data: {
      name: english.organization,
      slug: 'english-academy-e2e',
      description: '',
      onboardingCompleted: false,
      defaultLanguage: 'en',
    },
  });
  await prisma.organizationInvitation.create({
    data: {
      ...english.invitee,
      organizationId: englishOrganization.id,
      tokenHash: sha256(english.token),
      expiresAt: new Date(Date.now() + 7 * day),
      invitedById: sysadmin.id,
      sentAt: new Date(),
      sendAttempts: 1,
    },
  });
}

/** LOC-001-S11: accounts without a school, and a school to join (see `data.englishOnboarding`). */
async function seedEnglishOnboarding(prisma: PrismaClient, passwordHash: string) {
  const fx = data.englishOnboarding;
  const organization = await prisma.organization.create({
    data: { name: fx.organization, description: 'Datos de prueba e2e (LOC-001)', onboardingCompleted: true },
  });
  const school = await prisma.school.create({
    data: {
      organizationId: organization.id,
      name: fx.school.name,
      shortName: 'CIE',
      logo: '',
      address: 'Calle 5',
      city: fx.school.city,
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-ingreso@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const account = async (
    person: { email: string; firstName: string; lastName: string },
    fields: { language?: string; onboardingStep: string },
  ) => {
    const user = await prisma.user.create({
      data: {
        ...person,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        ...fields,
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    return user;
  };
  await account(fx.reader, { language: 'en', onboardingStep: 'choose-path' });
  await account(fx.switcher, { onboardingStep: 'choose-path' });
  await account(fx.guardian, { language: 'en', onboardingStep: 'choose-path' });
  const waiting = await account(fx.waiting, { language: 'en', onboardingStep: 'waiting-approval' });
  await prisma.joinRequest.create({
    data: { userId: waiting.id, schoolId: school.id, requestedRole: 'TEACHER', status: 'PENDING' },
  });
  const household = await prisma.household.create({
    data: { organizationId: organization.id, name: `Familia ${fx.child.lastName}`, address: 'Calle 5', phone: '000-0000' },
  });
  await prisma.student.create({
    data: {
      householdId: household.id,
      firstName: fx.child.firstName,
      middleName: '',
      fatherName: fx.child.lastName,
      motherName: '',
      studentCode: 'ALU-2026-0001',
      documentId: 'E2E-ING-1',
      organizationId: organization.id,
      schoolId: school.id,
      birthDate: new Date('2014-05-01'),
      gender: 'MALE',
      phone: '000-0000',
      enrollmentCode: fx.child.enrollmentCode,
      enrollmentCodeGeneratedAt: new Date(),
    },
  });
}

/** LOC-001-S12: the people who write to each other in English (see `data.englishMessages`). */
async function seedEnglishMessages(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.englishMessages;
  const organization = await prisma.organization.create({
    data: {
      name: fx.organization,
      description: 'Datos de prueba e2e (LOC-001)',
      onboardingCompleted: true,
      defaultLanguage: 'en',
    },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      shortName: 'CME',
      logo: '',
      address: 'Calle 6',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-mensajes@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const schoolId = school.id;
  const account = async (person: { email: string; firstName: string; lastName: string; role: string }, language = 'en') => {
    const { role, ...names } = person;
    const user = await prisma.user.create({
      data: {
        ...names,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        language,
        roleId: await roleId(role),
        organizationId,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' },
    });
    return user;
  };
  await account(fx.admin);
  await account(fx.spanishAdmin, 'es');
  await account(fx.staff);
  const teacherUser = await account(fx.teacher);
  const guardian = await account(fx.guardian);
  const studentUser = await account(fx.student);

  const teacher = await prisma.teacher.create({
    data: {
      userId: teacherUser.id,
      firstName: fx.teacher.firstName,
      fatherName: fx.teacher.lastName,
      organizationId,
      gender: 'MALE',
    },
  });
  const degree = await prisma.degree.create({ data: { name: 'Lab', shortName: 'LB', schoolId } });
  const studyPlan = await prisma.studyPlan.create({
    data: { name: 'Lab', shortName: 'LB', level: 8, description: 'Lab', degreeId: degree.id, schoolId },
  });
  const subject = await prisma.subject.create({
    data: { organizationId, name: fx.course.subject, code: fx.course.code, area: 'Ciencias' },
  });
  const course = await prisma.course.create({
    data: {
      name: fx.course.name,
      code: fx.course.code,
      shortName: fx.course.code,
      organizationId,
      schoolId,
      subjectId: subject.id,
      studyPlanId: studyPlan.id,
      teacherId: teacher.id,
    },
  });
  const classGroup = await prisma.classGroup.create({
    data: { name: fx.group, organizationId, schoolId, studyPlanId: studyPlan.id, active: true },
  });
  const household = await prisma.household.create({
    data: { organizationId, name: `Familia ${fx.student.lastName}`, address: 'Calle 6', phone: '000-0000' },
  });
  const student = await prisma.student.create({
    data: {
      firstName: fx.student.firstName,
      middleName: '',
      fatherName: fx.student.lastName,
      motherName: '',
      studentCode: 'ALU-2026-0001',
      documentId: 'E2E-MSG-1',
      organizationId,
      schoolId,
      classGroupId: classGroup.id,
      userId: studentUser.id,
      householdId: household.id,
      birthDate: new Date('2012-04-01'),
      gender: 'MALE',
      phone: '000-0000',
      courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } },
    },
  });
  await prisma.parent.create({
    data: {
      firstName: fx.guardian.firstName,
      fatherName: fx.guardian.lastName,
      documentId: 'E2E-MSG-PAR-1',
      phone: '000-0000',
      email: fx.guardian.email,
      relationship: 'Madre',
      organizationId,
      userId: guardian.id,
      students: { connect: { id: student.id } },
    },
  });
}

/** LOC-001-S13: a family that reads its finances in English (see `data.englishFinances`). */
async function seedEnglishFinances(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.englishFinances;
  const organization = await prisma.organization.create({
    data: {
      name: fx.organization,
      description: 'Datos de prueba e2e (LOC-001)',
      onboardingCompleted: true,
      defaultLanguage: 'en',
    },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      shortName: 'CFE',
      logo: '',
      address: 'Calle 7',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-finanzas@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const schoolId = school.id;
  const account = async (person: { email: string; firstName: string; lastName: string; role: string }) => {
    const { role, ...names } = person;
    const user = await prisma.user.create({
      data: {
        ...names,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        language: 'en',
        roleId: await roleId(role),
        organizationId,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' },
    });
    return user.id;
  };
  const adminId = await account(fx.admin);
  const guardianId = await account(fx.guardian);

  const household = await prisma.household.create({
    data: { organizationId, name: `Familia ${fx.student.lastName}`, address: 'Calle 7', phone: '000-0000' },
  });
  const student = await prisma.student.create({
    data: {
      firstName: fx.student.firstName,
      middleName: '',
      fatherName: fx.student.lastName,
      motherName: '',
      studentCode: 'ALU-2026-0001',
      documentId: 'E2E-FIN-EN-1',
      organizationId,
      schoolId,
      householdId: household.id,
      birthDate: new Date('2013-04-01'),
      gender: 'MALE',
      phone: '000-0000',
    },
  });
  await prisma.parent.create({
    data: {
      firstName: fx.guardian.firstName,
      fatherName: fx.guardian.lastName,
      documentId: 'E2E-FIN-EN-PAR-1',
      phone: '000-0000',
      email: fx.guardian.email,
      relationship: 'Madre',
      organizationId,
      userId: guardianId,
      students: { connect: { id: student.id } },
    },
  });
  const familyAccount = await prisma.familyAccount.create({
    data: { organizationId, schoolId, number: 1, students: { create: [{ studentId: student.id, schoolId }] } },
  });
  const accountId = familyAccount.id;

  const day = (offset: number) => {
    const at = new Date(Date.now() + offset * 86_400_000);
    return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  };
  const charge = async (of: { description: string; amount: number; inDays: number }, paidAmount = 0) => {
    const created = await prisma.charge.create({
      data: {
        organizationId,
        schoolId,
        accountId,
        studentId: student.id,
        year: new Date().getFullYear(),
        grossAmount: of.amount,
        netAmount: of.amount,
        paidAmount,
        dueDate: day(of.inDays),
        description: of.description,
      },
    });
    return created.id;
  };
  const pending = await charge(fx.charges.pending);
  await charge(fx.charges.overdue);
  const partial = await charge(fx.charges.partial, fx.offline.amount);
  const paid = await charge(fx.charges.paid, fx.charges.paid.amount);

  const card = { method: 'CARD', cardBrand: 'visa', cardLast4: '4242', provider: 'mock', payerUserId: guardianId } as const;
  const payment = (
    receiptNumber: number,
    amount: number,
    chargeId: string,
    rest: Omit<Prisma.PaymentUncheckedCreateInput, 'organizationId' | 'schoolId' | 'accountId' | 'amount' | 'receivedAt' | 'receiptNumber'>,
    reversedAt?: Date,
  ) =>
    prisma.payment.create({
      data: {
        ...rest,
        organizationId,
        schoolId,
        accountId,
        amount,
        receivedAt: day(-3),
        receiptNumber,
        allocations: { create: [{ chargeId, amount, reversedAt }] },
      },
    });
  await payment(1, fx.offline.amount, partial, {
    method: 'BANK_TRANSFER',
    status: 'COMPLETED',
    reference: fx.offline.reference,
    note: fx.offline.note,
    createdById: adminId,
  });
  await payment(2, fx.charges.paid.amount, paid, { ...card, status: 'COMPLETED', providerRef: 'mock_e2e_0002', createdById: guardianId });
  await payment(
    3,
    fx.charges.pending.amount,
    pending,
    {
      ...card,
      status: 'VOIDED',
      providerRef: 'mock_e2e_0003',
      createdById: guardianId,
      voidedAt: new Date(),
      voidedById: adminId,
      voidReason: fx.voidReason,
      refundRef: fx.refundRef,
    },
    new Date(),
  );
  await prisma.financeSettings.create({ data: { schoolId, receiptSeq: 3 } });
}

/** LOC-001-S14: a store read and bought from in English (see `data.englishStore`). */
async function seedEnglishStore(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.englishStore;
  const organization = await prisma.organization.create({
    data: {
      name: fx.organization,
      description: 'Datos de prueba e2e (LOC-001)',
      onboardingCompleted: true,
      defaultLanguage: 'en',
    },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      slug: fx.slug,
      shortName: 'CTA',
      logo: '',
      address: 'Calle 9',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-tienda@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const schoolId = school.id;
  const account = async (person: { email: string; firstName: string; lastName: string; role: string }) => {
    const { role, ...names } = person;
    const user = await prisma.user.create({
      data: {
        ...names,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        language: 'en',
        roleId: await roleId(role),
        organizationId,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' },
    });
    return user.id;
  };
  await account(fx.admin);
  const guardianId = await account(fx.guardian);
  const staffId = await account(fx.staff);
  await account(fx.student);

  const degree = await prisma.degree.create({ data: { name: 'Azul', shortName: 'AZ', schoolId } });
  const studyPlan = await prisma.studyPlan.create({
    data: { name: 'Azul', shortName: 'AZ', level: 7, description: 'Azul', degreeId: degree.id, schoolId },
  });
  const group = await prisma.classGroup.create({
    data: { name: fx.child.group, organizationId, schoolId, studyPlanId: studyPlan.id, active: true },
  });
  const household = await prisma.household.create({
    data: { organizationId, name: `Familia ${fx.child.lastName}`, address: 'Calle 9', phone: '000-0000' },
  });
  const student = await prisma.student.create({
    data: {
      firstName: fx.child.firstName,
      middleName: '',
      fatherName: fx.child.lastName,
      motherName: '',
      studentCode: 'ALU-2026-0001',
      documentId: 'E2E-STORE-EN-1',
      organizationId,
      schoolId,
      householdId: household.id,
      classGroupId: group.id,
      birthDate: new Date('2013-04-01'),
      gender: 'MALE',
      phone: '000-0000',
    },
  });
  await prisma.parent.create({
    data: {
      firstName: fx.guardian.firstName,
      fatherName: fx.guardian.lastName,
      documentId: 'E2E-STORE-EN-PAR-1',
      phone: '000-0000',
      email: fx.guardian.email,
      relationship: 'Madre',
      organizationId,
      userId: guardianId,
      students: { connect: { id: student.id } },
    },
  });
  await prisma.familyAccount.create({
    data: { organizationId, schoolId, number: 1, students: { create: [{ studentId: student.id, schoolId }] } },
  });

  await prisma.storeSettings.create({
    data: {
      schoolId,
      status: 'OPEN',
      ...fx.store,
      classroomDeliveryEnabled: true,
      chargeToAccountEnabled: true,
      orderSequence: fx.orders.own,
    },
  });
  const category = await prisma.storeCategory.create({ data: { schoolId, name: fx.category, sortOrder: 0 } });
  const eventAt = new Date(Date.now() + fx.festival.inDays * 86_400_000);
  const product = (input: {
    name: string;
    price: number;
    description?: string;
    fulfillment?: 'DIGITAL';
    eventAt?: Date;
    sizes: Record<string, number>;
  }) => {
    const { sizes, ...rest } = input;
    return prisma.storeProduct.create({
      data: {
        ...rest,
        schoolId,
        categoryId: category.id,
        // Older than the *New* badge's window.
        firstVisibleAt: new Date(Date.now() - 90 * 86_400_000),
        variants: { create: Object.entries(sizes).map(([label, stock], sortOrder) => ({ label, stock, sortOrder })) },
      },
      include: { variants: true },
    });
  };
  const shirt = await product({
    name: fx.shirt.name,
    description: fx.shirt.description,
    price: fx.shirt.price,
    sizes: fx.shirt.sizes,
  });
  await product({ name: fx.cap.name, price: fx.cap.price, sizes: { Única: 0 } });
  const festival = await product({
    name: fx.festival.name,
    price: fx.festival.price,
    fulfillment: 'DIGITAL',
    eventAt,
    sizes: { [fx.festival.size]: fx.festival.stock },
  });

  const now = new Date();
  const child = { studentId: student.id, classGroupName: group.name };
  const orders: (Partial<Prisma.StoreOrderUncheckedCreateInput> & { number: number; userId?: string })[] = [
    { number: fx.orders.unpaid, ...child, status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'CARD', notes: fx.note },
    { number: fx.orders.preparing, ...child, status: 'PROCESSING', paymentMethod: 'FAMILY_ACCOUNT', deliveryMethod: 'CLASSROOM' },
    { number: fx.orders.ready, ...child, status: 'READY', paymentStatus: 'PAID', readyAt: now },
    { number: fx.orders.delivered, ...child, status: 'DELIVERED', paymentStatus: 'PAID', readyAt: now, deliveredAt: now },
    { number: fx.orders.canceled, ...child, status: 'CANCELLED', paymentStatus: 'REFUNDED', cancelledAt: now, cancelReason: fx.cancelReason },
    { number: fx.orders.tickets, ...child, status: 'DELIVERED', paymentStatus: 'PAID', deliveryMethod: 'DIGITAL', deliveredAt: now },
    { number: fx.orders.own, userId: staffId, status: 'PENDING', paymentStatus: 'PENDING', paymentMethod: 'COUNTER' },
  ];
  // One at a time, so the creation times follow the order numbers.
  for (const { userId = guardianId, ...order } of orders) {
    const digital = order.deliveryMethod === 'DIGITAL';
    const of = digital ? festival : shirt;
    const quantity = digital ? fx.codes.length : 1;
    const created = await prisma.storeOrder.create({
      data: {
        ...order,
        schoolId,
        userId,
        pickupCode: order.number === fx.orders.ready ? fx.pickupCode : `100${order.number}`,
        total: Number(of.price) * quantity,
        items: {
          create: [
            {
              productId: of.id,
              variantId: of.variants[0].id,
              variantLabel: of.variants[0].label,
              quantity,
              unitPrice: of.price,
            },
          ],
        },
      },
      include: { items: true },
    });
    if (digital) {
      await prisma.storeTicket.createMany({
        data: fx.codes.map((code) => ({ schoolId, orderItemId: created.items[0].id, code })),
      });
    }
  }
}

/** LOC-001-S15: a gradebook graded in English (see `data.englishGradebook`). */
async function seedEnglishGradebook(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.englishGradebook;
  const organization = await prisma.organization.create({
    data: {
      name: fx.organization,
      description: 'Datos de prueba e2e (LOC-001)',
      onboardingCompleted: true,
      defaultLanguage: 'en',
    },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      shortName: 'CLV',
      logo: '',
      address: 'Calle 10',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-libro@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const schoolId = school.id;
  const account = async (person: { email: string; firstName: string; lastName: string; role: string }) => {
    const { role, ...names } = person;
    const user = await prisma.user.create({
      data: {
        ...names,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        roleId: await roleId(role),
        organizationId,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' },
    });
    return user.id;
  };
  const adminUserId = await account(fx.admin);
  const teacherUserId = await account(fx.teacher);
  const teacher = await prisma.teacher.create({
    data: {
      userId: teacherUserId,
      organizationId,
      firstName: fx.teacher.firstName,
      middleName: '',
      fatherName: fx.teacher.lastName,
      motherName: '',
      gender: 'FEMALE',
      private: { create: { documentId: 'E2E-BOOK-EN', birthDate: new Date('1985-01-01') } },
    },
  });
  const metric = await prisma.gradeMetric.create({ data: { ...data.metric, name: 'Escala Verde' } });
  const degree = await prisma.degree.create({ data: { name: 'Verde', shortName: 'VE', schoolId } });
  const studyPlan = await prisma.studyPlan.create({
    data: {
      name: 'Verde',
      shortName: 'VE',
      level: 7,
      description: 'Verde',
      degreeId: degree.id,
      schoolId,
      gradeMetricId: metric.id,
    },
  });
  const group = await prisma.classGroup.create({
    data: { name: fx.group, organizationId, schoolId, studyPlanId: studyPlan.id, teacherId: teacher.id, active: true },
  });
  await prisma.habitMetric.create({ data: { name: fx.habit, schoolId, order: 0 } });
  const subject = await prisma.subject.create({ data: { organizationId, ...fx.course, area: 'Ciencias' } });
  const course = await prisma.course.create({
    data: {
      ...fx.course,
      shortName: fx.course.code,
      organizationId,
      schoolId,
      subjectId: subject.id,
      studyPlanId: studyPlan.id,
      teacherId: teacher.id,
    },
  });
  const household = await prisma.household.create({
    data: { organizationId, name: 'Familia Verde', address: 'Calle 10', phone: '000-0000' },
  });
  const students: { id: string }[] = [];
  for (const [i, { firstName, lastName, documentId }] of fx.students.entries()) {
    students.push(
      await prisma.student.create({
        data: {
          firstName,
          middleName: '',
          fatherName: lastName,
          motherName: '',
          documentId,
          studentCode: `ALU-2026-000${i + 1}`,
          organizationId,
          schoolId,
          householdId: household.id,
          classGroupId: group.id,
          birthDate: new Date('2013-04-01'),
          gender: 'FEMALE',
          phone: '000-0000',
          courseEnrollments: { create: { courseId: course.id, source: 'PLAN' } },
        },
      }),
    );
  }

  const day = 86_400_000;
  const now = Date.now();
  const period = (name: string, shortName: string, from: number, to: number) =>
    prisma.period.create({
      data: {
        name,
        shortName,
        schoolId,
        year: school.currentYear,
        startDate: new Date(now + from * day),
        endDate: new Date(now + to * day),
      },
    });
  const closed = await period(fx.periods.closed, 'TV1', -120, -40);
  const open = await period(fx.periods.open, 'TV2', -30, 30);
  await prisma.schoolPeriodClosure.create({ data: { schoolId, periodId: closed.id } });

  const tests = await prisma.gradeBucket.create({ data: { name: fx.categories.tests, weight: 60, courseId: course.id } });
  const homework = await prisma.gradeBucket.create({
    data: { name: fx.categories.homework, weight: 40, courseId: course.id },
  });
  const column = async (title: string, bucketId: string, periodId: string, published: boolean, scores: (number | 'EX')[]) => {
    const grade = await prisma.grade.create({
      data: { title, courseId: course.id, bucketId, periodId, published, date: new Date(now - day) },
    });
    await prisma.studentGrade.createMany({
      data: scores.map((score, i) => ({
        gradeId: grade.id,
        studentId: students[i].id,
        score: score === 'EX' ? null : score,
        excused: score === 'EX',
        comments: i === 0 ? fx.comment : null,
      })),
    });
  };
  await column(fx.columns.published, tests.id, open.id, true, fx.students.map((s) => s.scores[0]));
  await column(fx.columns.draft, homework.id, open.id, false, fx.students.map((s) => s.scores[1]));
  await column(fx.columns.old, tests.id, closed.id, true, [4, 3, 2, 5]);

  // LOC-001-S15, the teacher's home and attendance.
  const weekdays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
  await prisma.classGroupWeeklySchedule.createMany({
    data: weekdays.flatMap((weekday) =>
      [data.schedule.early, data.schedule.late].map((times) => ({
        weekday,
        classGroupId: group.id,
        courseId: course.id,
        location: fx.room,
        ...times,
      })),
    ),
  });
  const handedIn = await prisma.assignment.create({
    data: {
      key: fx.assignment.key,
      keyNumber: 1,
      title: fx.assignment.title,
      details: 'Anoten lo que observen.',
      type: 'HOMEWORK',
      date: new Date(now),
      requireSubmission: true,
      schoolId,
      courseId: course.id,
      teacherId: teacher.id,
      dates: { create: { classGroupId: group.id, date: new Date(now) } },
    },
  });
  await prisma.assignmentKeySequence.create({ data: { schoolId, prefix: 'BOTV', last: 1 } });
  // LOC-001-S16: a submission to review, a file shared with the teacher, and a quiz with a handed-in attempt.
  const pdf = (name: string, ownerId: string) => ({
    organizationId,
    ownerId,
    name,
    mimeType: 'application/pdf',
    size: 2048,
    storageKey: `e2e/${course.id}/${randomUUID()}.pdf`,
  });
  const submitted = await prisma.file.create({ data: pdf(fx.submissionFile, adminUserId) });
  await prisma.assignmentSubmission.create({
    data: { assignmentId: handedIn.id, studentId: students[0].id, fileId: submitted.id },
  });
  await prisma.file.create({
    data: { ...pdf(fx.sharedFile, adminUserId), sharesUsers: { create: { userId: teacherUserId, permission: 'VIEW' } } },
  });
  const quiz = await prisma.quiz.create({
    data: {
      title: fx.quiz.title,
      organizationId,
      courseId: course.id,
      teacherId: teacher.id,
      questions: {
        create: {
          type: 'SINGLE_CHOICE',
          question: `<p>${fx.quiz.question}</p>`,
          points: 10,
          position: 0,
          options: { create: fx.quiz.options.map((option, position) => ({ option, position, isCorrect: position === 0 })) },
        },
      },
    },
    include: { questions: { include: { options: true } } },
  });
  const [question] = quiz.questions;
  const opensAt = new Date(now - 3 * day);
  const closesAt = new Date(now - 2 * day);
  const schedule = await prisma.quizSchedule.create({
    data: { quizId: quiz.id, classGroupId: group.id, opensAt, closesAt },
  });
  await prisma.quizAttempt.create({
    data: {
      quizId: quiz.id,
      scheduleId: schedule.id,
      studentId: students[0].id,
      startedAt: opensAt,
      deadlineAt: closesAt,
      submittedAt: new Date(opensAt.getTime() + 600_000),
      score: 10,
      gradedAt: new Date(opensAt.getTime() + 600_000),
      answers: {
        create: {
          questionId: question.id,
          points: 10,
          gradedAt: new Date(opensAt.getTime() + 600_000),
          options: { connect: question.options.filter((o) => o.isCorrect).map((o) => ({ id: o.id })) },
        },
      },
    },
  });
  // LOC-001-S16: the course page's Files and Channels tabs.
  await prisma.file.create({
    data: {
      organizationId,
      ownerId: teacherUserId,
      name: fx.file,
      mimeType: 'application/pdf',
      size: 2048,
      storageKey: `e2e/${course.id}/guia.pdf`,
      sharesCourses: { create: { courseId: course.id, permission: 'VIEW' } },
    },
  });
  await prisma.channel.create({
    data: { organizationId, scope: 'COURSE', schoolId, courseId: course.id, name: fx.channel, createdById: teacherUserId },
  });
  const parentUserId = await account(fx.guardian);
  await prisma.directConversation.create({
    data: {
      organizationId,
      staffUserId: teacherUserId,
      parentUserId,
      studentId: students[0].id,
      lastMessageAt: new Date(now - 3_600_000),
      messages: {
        create: [
          { senderId: teacherUserId, body: 'Buenos días.', createdAt: new Date(now - 2 * day) },
          { senderId: parentUserId, body: fx.familyMessage, createdAt: new Date(now - 3_600_000) },
        ],
      },
    },
  });
}

/** LOC-001-S16: a group's weekly schedule, edited and read in English (see `data.englishSchedule`). */
async function seedEnglishSchedule(
  prisma: PrismaClient,
  passwordHash: string,
  roleId: (name: string) => Promise<string>,
) {
  const fx = data.englishSchedule;
  const organization = await prisma.organization.create({
    data: {
      name: fx.organization,
      description: 'Datos de prueba e2e (LOC-001)',
      onboardingCompleted: true,
      defaultLanguage: 'en',
    },
  });
  const organizationId = organization.id;
  const school = await prisma.school.create({
    data: {
      organizationId,
      name: fx.school,
      shortName: 'CRE',
      logo: '',
      address: 'Calle 11',
      city: 'Ciudad',
      state: 'Estado',
      zip: '0000',
      country: 'PA',
      email: 'colegio-reloj@skooltrak.test',
      phone: '000-0000',
      website: 'https://skooltrak.test',
      currentYear: new Date().getFullYear(),
    },
  });
  const schoolId = school.id;
  const account = async (person: { email: string; firstName: string; lastName: string; role: string }) => {
    const { role, ...names } = person;
    const user = await prisma.user.create({
      data: {
        ...names,
        name: `${person.firstName} ${person.lastName}`,
        password: passwordHash,
        emailVerified: true,
        roleId: await roleId(role),
        organizationId,
        onboardingStep: 'completed',
      },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: 'credential', userId: user.id, password: passwordHash },
    });
    await prisma.member.create({
      data: { id: randomUUID(), organizationId, userId: user.id, role: role === 'ORG_ADMIN' ? 'owner' : 'member' },
    });
    return user.id;
  };
  await account(fx.admin);
  const teacher = await prisma.teacher.create({
    data: {
      userId: await account(fx.teacher),
      organizationId,
      firstName: fx.teacher.firstName,
      middleName: '',
      fatherName: fx.teacher.lastName,
      motherName: '',
      gender: 'FEMALE',
      private: { create: { documentId: 'E2E-CLOCK-EN', birthDate: new Date('1985-01-01') } },
    },
  });
  const metric = await prisma.gradeMetric.create({ data: { ...data.metric, name: 'Escala Reloj' } });
  const degree = await prisma.degree.create({ data: { name: 'Reloj', shortName: 'RE', schoolId } });
  const studyPlan = await prisma.studyPlan.create({
    data: {
      name: 'Reloj',
      shortName: 'RE',
      level: 7,
      description: 'Reloj',
      degreeId: degree.id,
      schoolId,
      gradeMetricId: metric.id,
    },
  });
  const group = await prisma.classGroup.create({
    data: { name: fx.group, organizationId, schoolId, studyPlanId: studyPlan.id, teacherId: teacher.id, active: true },
  });
  const courses = {} as Record<'first' | 'second', string>;
  for (const key of ['first', 'second'] as const) {
    const subject = await prisma.subject.create({ data: { organizationId, ...fx.courses[key], area: 'Ciencias' } });
    const course = await prisma.course.create({
      data: {
        ...fx.courses[key],
        shortName: fx.courses[key].code,
        organizationId,
        schoolId,
        subjectId: subject.id,
        studyPlanId: studyPlan.id,
        teacherId: teacher.id,
      },
    });
    courses[key] = course.id;
  }
  await prisma.classGroupWeeklySchedule.createMany({
    data: fx.seeded.map(({ course, ...slot }) => ({
      ...slot,
      classGroupId: group.id,
      courseId: courses[course],
      location: fx.room,
    })),
  });
}

async function main() {
  const databaseUrl = e2eDatabaseUrl();
  console.log(`Preparing e2e database "${new URL(databaseUrl).pathname.slice(1)}"…`);
  // Prisma 7 `migrate reset` does not run the seed, so roles and fixtures are seeded explicitly.
  run('bunx', ['prisma', 'migrate', 'reset', '--force'], databaseUrl);
  run('bun', ['prisma/scripts/seed-roles-permissions.ts'], databaseUrl);
  await seedFixtures(databaseUrl);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
