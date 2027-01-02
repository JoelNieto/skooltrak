import { PrismaClient } from '@generated/prisma';
import { PrismaPg } from '@prisma/adapter-pg';
import { SharedQuizListQueryDto } from './dto/quiz-list-query.dto';
import { session } from './quiz-store.fake';
import { QuizzesService } from './quizzes.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/**
 * Which shared quizzes a teacher finds (ACA-004-S10), against a real Postgres: the filters through the
 * course, its school and its teacher, and the order. Runs only when QUIZ_ATTEMPTS_TEST_DATABASE_URL points at a
 * migrated database whose name contains "e2e" or "test"; skipped otherwise. It writes its own schools and
 * removes them.
 */
const url = process.env['QUIZ_ATTEMPTS_TEST_DATABASE_URL'];
const describeDb = url && /e2e|test/i.test(url) ? describe : describe.skip;

describeDb('the shared quizzes against Postgres @FR-ACA-004.24', () => {
  const tag = `aca-s10-${Date.now()}`;
  const org = `${tag}-org`;
  const other = `${tag}-other`;
  const NOW = new Date('2027-01-11T12:00:00.000Z');

  let prisma: PrismaClient;
  let service: QuizzesService;
  let schoolId: string;
  let secondSchoolId: string;

  const teacher = (name: string, organizationId = org) => session(`${tag}-${name}`, 'TEACHER', organizationId);
  const query = (change: Partial<SharedQuizListQueryDto> = {}) => Object.assign(new SharedQuizListQueryDto(), change);
  const titles = async (name: string, change: Partial<SharedQuizListQueryDto> = {}, organizationId = org) =>
    (await service.findShared(teacher(name, organizationId), query(change))).data.map((q) => q.title);

  const newSchool = async (organizationId: string, name: string) =>
    (
      await prisma.school.create({
        data: {
          organizationId,
          name: `${tag} ${name}`,
          shortName: 'S',
          logo: '',
          address: '',
          city: '',
          state: '',
          zip: '',
          country: '',
          email: '',
          phone: '',
          website: '',
        },
      })
    ).id;

  const newTeacher = async (name: string, firstName: string, organizationId = org) => {
    await prisma.user.create({
      data: { id: `${tag}-${name}`, email: `${tag}-${name}@e2e.test`, firstName, lastName: 'E', password: 'x' },
    });
    return (
      await prisma.teacher.create({
        data: { organizationId, firstName, fatherName: 'Prueba', gender: 'FEMALE', userId: `${tag}-${name}` },
      })
    ).id;
  };

  const newCourse = async (school: string, name: string, teacherId: string | null, organizationId = org) => {
    const degree = await prisma.degree.create({ data: { schoolId: school, name: `${tag} ${name}`, shortName: 'D' } });
    const subject = await prisma.subject.create({ data: { organizationId, name: `${tag} ${name}`, code: 'M' } });
    const plan = await prisma.studyPlan.create({
      data: { schoolId: school, degreeId: degree.id, name: `${tag} ${name}`, shortName: 'P', level: 7 },
    });
    return (
      await prisma.course.create({
        data: {
          schoolId: school,
          organizationId,
          name,
          code: name,
          shortName: name,
          subjectId: subject.id,
          studyPlanId: plan.id,
          teacherId,
        },
      })
    ).id;
  };

  const newQuiz = (title: string, courseId: string, sharedAt: Date | null, questions = 0, organizationId = org) =>
    prisma.quiz.create({
      data: {
        title,
        organizationId,
        courseId,
        sharedAt,
        questions: {
          create: Array.from({ length: questions }, (_, position) => ({
            question: '<p>a</p>',
            type: 'TEXT' as const,
            position,
            points: 2.5,
          })),
        },
      },
    });

  beforeAll(async () => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    service = new QuizzesService(prisma as never, { now: () => NOW });
    await prisma.organization.createMany({
      data: [
        { id: org, name: tag, description: '' },
        { id: other, name: `${tag} other`, description: '' },
      ],
    });
    schoolId = await newSchool(org, 'A');
    secondSchoolId = await newSchool(org, 'B');
    const ana = await newTeacher('ana', 'Ana');
    const carla = await newTeacher('carla', 'Carla');
    const beto = await newTeacher('beto', 'Beto');
    const nora = await newTeacher('nora', 'Nora', other);

    const math = await newCourse(schoolId, 'Matemáticas', ana);
    const art = await newCourse(schoolId, 'Arte', carla);
    const empty = await newCourse(schoolId, 'Historia', null);
    const far = await newCourse(secondSchoolId, 'Ciencias', beto);
    const abroad = await newCourse(await newSchool(other, 'C'), 'Música', nora, other);

    await newQuiz('Fracciones', math, new Date('2027-01-09T12:00:00Z'), 2);
    await newQuiz('Privado', math, null);
    await newQuiz('Colores', art, new Date('2027-01-10T12:00:00Z'));
    await newQuiz('Mapas', empty, new Date('2027-01-08T12:00:00Z'), 1);
    await newQuiz('Células', far, new Date('2027-01-10T12:00:00Z'));
    await newQuiz('Ritmos', abroad, new Date('2027-01-10T12:00:00Z'), 0, other);
  }, 60_000);

  afterAll(async () => {
    const organizationId = { in: [org, other] };
    await prisma.quiz.deleteMany({ where: { organizationId } });
    await prisma.course.deleteMany({ where: { organizationId } });
    await prisma.teacher.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { id: { startsWith: tag } } });
    await prisma.$disconnect();
  }, 60_000);

  it('finds the shared ones of the caller’s schools, without their own, the last shared first', async () => {
    expect(await titles('carla')).toEqual(['Fracciones', 'Mapas']);
    expect(await titles('ana')).toEqual(['Colores', 'Mapas']);
    expect(await titles('beto')).toEqual([]);
    expect(await titles('nora', {}, other)).toEqual([]);
    // A session of another organization reaches nothing of this one.
    expect(await titles('carla', {}, other)).toEqual([]);
  });

  it('counts what it finds, with each one’s teacher, questions and points', async () => {
    const page = await service.findShared(teacher('carla'), query({ schoolId }));
    expect(page.meta.total).toBe(2);
    expect(page.data.map((q) => [q.title, q.course.name, q.teacher, q.questionCount, q.totalPoints])).toEqual([
      ['Fracciones', 'Matemáticas', 'Ana Prueba', 2, 5],
      ['Mapas', 'Historia', null, 1, 2.5],
    ]);
    expect(await titles('carla', { schoolId: secondSchoolId })).toEqual([]);
  });

  it('searches the title, the course and the teacher’s name', async () => {
    expect(await titles('carla', { search: 'fracc' })).toEqual(['Fracciones']);
    expect(await titles('carla', { search: 'histo' })).toEqual(['Mapas']);
    expect(await titles('carla', { search: 'ana prueba' })).toEqual(['Fracciones']);
    expect(await titles('carla', { search: 'carla' })).toEqual([]);
    expect(await titles('carla', { search: 'privado' })).toEqual([]);
  });

  it('sorts by title, course and number of questions, and pages', async () => {
    expect(await titles('carla', { orderBy: 'title', orderDirection: 'desc' })).toEqual(['Mapas', 'Fracciones']);
    expect(await titles('carla', { orderBy: 'course' })).toEqual(['Mapas', 'Fracciones']);
    expect(await titles('carla', { orderBy: 'questions' })).toEqual(['Mapas', 'Fracciones']);
    expect(await titles('carla', { pageSize: 1, page: 2 })).toEqual(['Mapas']);
  });
});
