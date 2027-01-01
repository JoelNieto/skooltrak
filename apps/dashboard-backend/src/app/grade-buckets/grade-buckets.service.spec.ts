jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

import { apiError } from '@/auth/errors';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { GradeBucketsService } from './grade-buckets.service';

describe('GradeBucketsService', () => {
  it("lists one course's buckets", async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'B1' }]);
    const service = new GradeBucketsService({ gradeBucket: { findMany } } as never);
    await expect(service.findManyByCourseId('C1')).resolves.toEqual([{ id: 'B1' }]);
    expect(findMany).toHaveBeenCalledWith({ where: { courseId: 'C1' } });
  });

  /** The category as the transaction finds it, with its columns' publication. */
  function build({ bucket = true, columns = [] as boolean[] }) {
    const held = columns.map((published, n) => ({ id: `GR${n}`, courseId: 'C1', periodId: 'P1', published }));
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce(bucket ? [{ id: 'B1' }] : []).mockResolvedValue(held),
      grade: { findMany: jest.fn().mockResolvedValue(held.map(({ id }) => ({ id }))) },
      gradeBucket: { delete: jest.fn().mockResolvedValue({ id: 'B1' }) },
    };
    const service = new GradeBucketsService({ $transaction: (run: (client: typeof tx) => unknown) => run(tx) } as never);
    return { service, tx };
  }

  it('keeps a category with a published column, for any caller (BR-ASM-001.9)', async () => {
    const { service, tx } = build({ columns: [false, true] });
    await expect(service.remove('B1')).rejects.toEqual(new ConflictException(apiError('grades.categoryHasPublished')));
    expect(tx.gradeBucket.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['only drafts', [false, false]],
    ['no columns', []],
  ])('deletes a category with %s', async (_what, columns) => {
    const { service, tx } = build({ columns });
    await expect(service.remove('B1')).resolves.toEqual({ id: 'B1' });
    expect(tx.gradeBucket.delete).toHaveBeenCalledWith({ where: { id: 'B1' } });
  });

  it('answers 404 for a category gone meanwhile', async () => {
    const { service, tx } = build({ bucket: false });
    await expect(service.remove('B1')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.gradeBucket.delete).not.toHaveBeenCalled();
  });
});
