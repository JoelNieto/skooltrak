import { Injectable } from '@nestjs/common';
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

  remove(id: string) {
    return this.prisma.gradeBucket.delete({ where: { id } });
  }
}
