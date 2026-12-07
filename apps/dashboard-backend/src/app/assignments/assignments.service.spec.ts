import { Test, TestingModule } from '@nestjs/testing';
import { AssignmentChannelsService } from '../communication/assignment-channels.service';
import { PrismaService } from '../prisma.service';
import { AssignmentsService } from './assignments.service';

describe('AssignmentsService', () => {
  let service: AssignmentsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AssignmentsService],
    })
      .useMocker(() => ({}))
      .compile();

    service = await module.resolve(AssignmentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

/** COM-003-S02: every assignment gets its Q&A channel, and its dates move the close time. */
describe('AssignmentsService and its Q&A channel', () => {
  const tx = {
    course: { findUnique: jest.fn().mockResolvedValue({ code: 'Mat 7°' }) },
    assignment: { create: jest.fn().mockResolvedValue({ id: 'a1' }) },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([{ last: 12 }]),
  };
  const prisma = {
    assignment: { update: jest.fn().mockResolvedValue({ id: 'a1' }), findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const channels = { ensureFor: jest.fn().mockResolvedValue({ id: 'ch1' }), syncCloseTime: jest.fn() };
  const service = new AssignmentsService(
    prisma as unknown as PrismaService,
    channels as unknown as AssignmentChannelsService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('creates the Q&A channel with the assignment @FR-COM-003.17', async () => {
    await service.create({ title: 'Fracciones', courseId: 'c1' } as never, 's1');
    expect(channels.ensureFor).toHaveBeenCalledWith('a1');
  });

  it('numbers the key and inserts the assignment in one transaction @FR-ACA-003.1', async () => {
    await service.create({ title: 'Guía 4', courseId: 'c1' } as never, 's1');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.assignment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ key: 'MAT7-12', keyNumber: 12, schoolId: 's1' }) }),
    );
    // The sequence was taken with the sanitised prefix of the course's code.
    expect(tx.$executeRaw.mock.calls[0].slice(1)).toEqual(['s1', 'MAT7']);
  });

  it('never changes the key on update @FR-ACA-003.1', async () => {
    await service.update('a1', { id: 'a1', title: 'Otro', key: 'HACK-1', keyNumber: 1 } as never);
    const data = prisma.assignment.update.mock.calls[0][0].data;
    expect(data).toEqual({ title: 'Otro' });
  });

  it('lists the organization without a filter when there is no search @FR-ACA-003.4', async () => {
    await service.findAll('org-1');
    await service.findAll('org-1', '  ');
    for (const [args] of prisma.assignment.findMany.mock.calls) {
      expect(args.where).toEqual({ course: { organizationId: 'org-1' } });
    }
  });

  it('searches by key prefix or title, case-insensitively, inside the organization @FR-ACA-003.4', async () => {
    await service.findAll('org-1', ' #mat7-1 ');
    expect(prisma.assignment.findMany.mock.calls[0][0].where).toEqual({
      course: { organizationId: 'org-1' },
      OR: [
        { key: { startsWith: 'mat7-1', mode: 'insensitive' } },
        { title: { contains: 'mat7-1', mode: 'insensitive' } },
      ],
    });
  });

  it('recomputes the close time when dates are added @FR-COM-003.18', async () => {
    await service.update('a1', { id: 'a1', groupDates: [{ date: new Date(), classGroupId: 'g1' }] } as never);
    expect(channels.syncCloseTime).toHaveBeenCalledWith('a1');
  });

  it('leaves the close time when no dates change', async () => {
    await service.update('a1', { id: 'a1', title: 'Otro título' } as never);
    expect(channels.syncCloseTime).not.toHaveBeenCalled();
  });
});
