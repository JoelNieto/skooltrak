import { apiError } from '@/auth/errors';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { holdColumns } from '../grades/hold-columns';
import { PrismaService } from '../prisma.service';
import { CreateGradeBucketInput } from './dto/create-grade-bucket.input';
import { UpdateGradeBucketInput } from './dto/update-grade-bucket.input';
import { pickFields, requireText } from '@/auth/pick-fields';

/** The columns of a grade bucket a request may set. */
const BUCKET_FIELDS = ['name', 'weight', 'courseId'] as const;

@Injectable()
export class GradeBucketsService {
  constructor(private readonly prisma: PrismaService) {}
  create(createGradeBucketInput: CreateGradeBucketInput) {
    return this.prisma.gradeBucket.create({ data: pickFields(createGradeBucketInput, BUCKET_FIELDS) });
  }

  findManyByCourseId(courseId: string) {
    return this.prisma.gradeBucket.findMany({ where: { courseId } });
  }

  findOne(id: string) {
    return this.prisma.gradeBucket.findUnique({ where: { id } });
  }

  update(id: string, updateGradeBucketInput: UpdateGradeBucketInput) {
    return this.prisma.gradeBucket.update({
      where: { id: requireText(id, 'id') },
      data: pickFields(updateGradeBucketInput, BUCKET_FIELDS),
    });
  }

  /**
   * Deleting a category deletes its columns, so one with a published column is kept (BR-ASM-001.9).
   * Its row is held first, so that no column is added or moved into it meanwhile.
   */
  remove(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const [bucket] = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "grade_buckets" WHERE "id" = ${id} FOR UPDATE`;
      if (!bucket) throw new NotFoundException(apiError('family.bucketNotFound'));
      const columns = await tx.grade.findMany({ where: { bucketId: id }, select: { id: true } });
      const held = columns.length ? await holdColumns(tx, columns.map((c) => c.id), 'publish') : [];
      if (held.some((c) => c.published)) throw new ConflictException(apiError('grades.categoryHasPublished'));
      return tx.gradeBucket.delete({ where: { id } });
    });
  }
}
