jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { clipLabel, guardianLabel, LABEL_MAX, pairKey, teacherLabel, teacherLabels } from './direct-labels';

describe('direct labels (COM-006 BR .5)', () => {
  it('puts the homeroom first, then the courses @BR-COM-006.5', () => {
    expect(teacherLabel('6.° A', ['Ciencias', 'Matemáticas'])).toBe('Consejero/a de 6.° A, Ciencias, Matemáticas');
    expect(teacherLabel(null, ['Ciencias'])).toBe('Ciencias');
    expect(teacherLabel('6.° A', [])).toBe('Consejero/a de 6.° A');
    expect(teacherLabel(null, [])).toBeNull();
  });

  it('cuts to 80 characters with an ellipsis @BR-COM-006.5', () => {
    const long = teacherLabel('6.° A', ['Matemáticas aplicadas', 'Ciencias naturales y ambiente', 'Educación física y salud', 'Artes plásticas']) as string;
    expect(long).toHaveLength(LABEL_MAX);
    expect(long.endsWith('…')).toBe(true);
    expect(clipLabel('x'.repeat(80))).toHaveLength(80);
    expect(clipLabel('x'.repeat(80))).not.toContain('…');
  });

  it('names the guardian by their school, cutting a long school name @BR-COM-006.5', () => {
    expect(guardianLabel('Colegio San José')).toBe('Acudiente · Colegio San José');
    expect(guardianLabel(null)).toBe('Acudiente');
    const label = guardianLabel('Instituto '.repeat(12));
    expect(label.startsWith('Acudiente · Instituto')).toBe(true);
    expect(label).toHaveLength(LABEL_MAX);
  });

  describe('teacherLabels', () => {
    const pair = (teacherUserId: string, studentId: string, group: { name: string; teacherId: string | null } | null = null) => ({
      teacherUserId,
      organizationId: 'org-1',
      studentId,
      group,
    });
    function setup() {
      const prisma = {
        teacher: {
          findMany: jest.fn(async () => [
            { id: 'T1', userId: 'u-t1', organizationId: 'org-1' },
            { id: 'T2', userId: 'u-t2', organizationId: 'org-1' },
          ]),
        },
        course: {
          findMany: jest.fn(async () => [
            { name: 'Ciencias', teacherId: 'T1', enrollments: [{ studentId: 'st-1' }, { studentId: 'st-2' }] },
            { name: 'Matemáticas', teacherId: 'T1', enrollments: [{ studentId: 'st-1' }] },
            { name: 'Inglés', teacherId: 'T2', enrollments: [{ studentId: 'st-2' }] },
          ]),
        },
      };
      return prisma;
    }

    it('reads each pair\'s homeroom and courses in two queries, whatever the number of pairs @BR-COM-006.5', async () => {
      const prisma = setup();
      const pairs = [
        pair('u-t1', 'st-1', { name: '6.° A', teacherId: 'T1' }),
        pair('u-t1', 'st-2', { name: '6.° B', teacherId: 'T9' }),
        pair('u-t2', 'st-2', { name: '6.° B', teacherId: 'T9' }),
        pair('u-t2', 'st-1'),
        pair('u-unknown', 'st-1'),
      ];
      const labels = await teacherLabels(prisma as never, pairs);
      expect(labels.get(pairKey(pairs[0]))).toBe('Consejero/a de 6.° A, Ciencias, Matemáticas');
      expect(labels.get(pairKey(pairs[1]))).toBe('Ciencias');
      expect(labels.get(pairKey(pairs[2]))).toBe('Inglés');
      expect(labels.get(pairKey(pairs[3]))).toBeNull();
      expect(labels.get(pairKey(pairs[4]))).toBeNull();
      expect(prisma.teacher.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.course.findMany).toHaveBeenCalledTimes(1);
    });

    it('does not filter by acceptsParentMessages @BR-COM-006.5', async () => {
      const prisma = setup();
      await teacherLabels(prisma as never, [pair('u-t1', 'st-1')]);
      expect(JSON.stringify(prisma.teacher.findMany.mock.calls[0])).not.toContain('acceptsParentMessages');
    });

    it('asks nothing for no pairs', async () => {
      const prisma = setup();
      await teacherLabels(prisma as never, []);
      expect(prisma.teacher.findMany).not.toHaveBeenCalled();
    });
  });
});
