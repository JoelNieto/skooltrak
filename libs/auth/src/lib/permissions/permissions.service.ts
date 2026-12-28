import { FetchDataQueryDto } from '@/api-contracts';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CreatePermissionInput } from './dto/create-permission.input';
import { UpdatePermissionInput } from './dto/update-permission.input';
import { pickFields, requireText } from '../pick-fields';

const PERMISSION_FIELDS = ['descriptiveId', 'description'] as const;

@Injectable()
export class PermissionsService {
  constructor(private prisma: PrismaService) {}

  create(createPermissionInput: CreatePermissionInput) {
    return this.prisma.permission.create({
      data: pickFields(createPermissionInput, PERMISSION_FIELDS),
    });
  }

  findAll(fetchDataInput: FetchDataQueryDto) {
    const { skip, pageSize, search } = fetchDataInput;
    return this.prisma.permission.findMany({
      skip,
      take: pageSize,
      where: {
        OR: [
          { description: { contains: search, mode: 'insensitive' } },
          { descriptiveId: { contains: search, mode: 'insensitive' } },
        ],
      },
    });
  }

  count(fetchDataInput: FetchDataQueryDto) {
    const { search } = fetchDataInput;
    return this.prisma.permission.count({
      where: {
        OR: [
          { description: { contains: search, mode: 'insensitive' } },
          { descriptiveId: { contains: search, mode: 'insensitive' } },
        ],
      },
    });
  }

  findOne(id: string) {
    return this.prisma.permission.findUnique({ where: { id } });
  }

  update(id: string, updatePermissionInput: UpdatePermissionInput) {
    return this.prisma.permission.update({
      where: { id: requireText(id, 'id') },
      data: pickFields(updatePermissionInput, PERMISSION_FIELDS),
    });
  }

  remove(id: string) {
    return this.prisma.permission.delete({ where: { id } });
  }
}
