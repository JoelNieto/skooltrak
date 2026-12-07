import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import { Prisma } from '@generated/prisma';
import { Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { FetchDataInput } from '../fetch-data.input';
import { listOrderBy, ListSorts } from '../list-order';
import { PrismaService } from '../prisma.service';
import { CreateParentInput } from './dto/create-parent.input';
import { UpdateParentInput } from './dto/update-parent.input';

/** The columns the directory sorts by (the table's uiSortHeader keys). */
const PARENT_SORTS = {
  name: (d) => [{ firstName: d }, { fatherName: d }],
  relationship: (d) => ({ relationship: d }),
  email: (d) => ({ email: d }),
  createdAt: (d) => ({ createdAt: d }),
} satisfies ListSorts<Prisma.ParentOrderByWithRelationInput>;

/**
 * What staff see of a parent in the directory: contact details and linked students, not the
 * personal profile (document, occupation, address).
 */
const PARENT_DIRECTORY_SELECT = {
  id: true,
  firstName: true,
  middleName: true,
  fatherName: true,
  motherName: true,
  relationship: true,
  phone: true,
  email: true,
  userId: true,
  createdAt: true,
  students: {
    select: { id: true, firstName: true, fatherName: true, classGroup: { select: { id: true, name: true } } },
    orderBy: [{ firstName: 'asc' }, { fatherName: 'asc' }],
  },
} satisfies Prisma.ParentSelect;

function parentSearchWhere(search: string | undefined): Prisma.ParentWhereInput {
  if (!search) return {};
  const contains = { contains: search, mode: 'insensitive' } as const;
  return {
    OR: [
      { firstName: contains },
      { fatherName: contains },
      { motherName: contains },
      { email: contains },
      { phone: contains },
      { documentId: contains },
      { students: { some: { OR: [{ firstName: contains }, { fatherName: contains }] } } },
    ],
  };
}

@Injectable({ scope: Scope.REQUEST })
export class ParentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  async create(createParentInput: CreateParentInput) {
    // A body never picks the household: a new guardian joins the household of the first student they are linked to (PPL-002 FR .9).
    const { studentIds, householdId: _household, ...rest } = createParentInput as CreateParentInput & { householdId?: string | null };
    const first = studentIds?.length
      ? await this.prisma.student.findFirst({ where: { id: studentIds[0], organizationId: this.organizationId() }, select: { householdId: true } })
      : null;

    return this.prisma.parent.create({
      data: {
        ...rest,
        householdId: first?.householdId,
        students: studentIds?.length ? { connect: studentIds.map((id) => ({ id })) } : undefined,
      },
      include: { students: true },
    });
  }

  /** The organization's parent directory, one page at a time. */
  async findAll(fetchDataInput: FetchDataQueryDto) {
    const { skip, pageSize, page, search, orderBy, orderDirection } = fetchDataInput;
    const where: Prisma.ParentWhereInput = { organizationId: this.organizationId(), ...parentSearchWhere(search) };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.parent.findMany({
        where,
        select: PARENT_DIRECTORY_SELECT,
        skip,
        take: pageSize,
        orderBy: listOrderBy<Prisma.ParentOrderByWithRelationInput>({ orderBy, orderDirection }, PARENT_SORTS, {
          orderBy: 'name',
          orderDirection: 'asc',
        }),
      }),
      this.prisma.parent.count({ where }),
    ]);
    return new PaginatedResponseDto(data, total, page, pageSize);
  }

  getCount(fetchDataInput: FetchDataInput) {
    return this.prisma.parent.count({
      where: { organizationId: this.organizationId(), ...parentSearchWhere(fetchDataInput.search) },
    });
  }

  findOne(id: string) {
    return this.prisma.parent.findFirstOrThrow({
      where: { id, organizationId: this.organizationId() },
      include: {
        students: {
          include: { user: true, classGroup: true },
        },
      },
    });
  }

  findByStudentId(studentId: string) {
    return this.prisma.parent.findMany({
      where: {
        organizationId: this.organizationId(),
        students: { some: { id: studentId } },
      },
      include: { students: true },
    });
  }

  /** The caller's organization; lists and lookups never reach past it. */
  private organizationId(): string {
    const { organizationId } = (this.request.user ?? {}) as { organizationId?: string };
    // An empty id matches nothing, so a session without an organization sees no parents.
    return organizationId ?? '';
  }

  async update(id: string, updateParentInput: UpdateParentInput) {
    // The household is changed through the student's link, never from a body (it could point at another organization's).
    const { studentIds, householdId: _household, ...rest } = updateParentInput as UpdateParentInput & { householdId?: string | null };

    // If studentIds is provided, update the relationship
    if (studentIds !== undefined) {
      return this.prisma.parent.update({
        where: { id },
        data: {
          ...rest,
          students: {
            set: studentIds.map((studentId) => ({ id: studentId })),
          },
        },
        include: { students: true },
      });
    }

    return this.prisma.parent.update({
      where: { id },
      data: rest,
      include: { students: true },
    });
  }

  remove(id: string) {
    return this.prisma.parent.delete({ where: { id } });
  }

  /**
   * Returns all children of the authenticated parent across every Organization
   * they belong to (unified "My Children" view for federated parents).
   */
  getMyChildren(userId: string) {
    return this.prisma.parent.findMany({
      where: { userId },
      include: {
        students: {
          include: {
            user: true,
            classGroup: true,
            school: { select: { id: true, name: true, shortName: true, logo: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Updates the authenticated parent's own profile for a specific (per-org) Parent record.
   * Verifies ownership before applying changes.
   */
  async updateMyProfile(userId: string, parentId: string, data: Partial<UpdateParentInput>) {
    const parent = await this.prisma.parent.findFirstOrThrow({
      where: { id: parentId, userId },
    });

    const { studentIds, organizationId, userId: _u, id: _id, ...rest } = data as any;

    return this.prisma.parent.update({
      where: { id: parent.id },
      data: rest,
      include: { students: true },
    });
  }
}
