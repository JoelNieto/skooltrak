import { FetchDataQueryDto, PaginatedResponseDto } from '@/api-contracts';
import type { AuthUserContext } from '@/auth';
import { pickFields, requireIds, requireText } from '@/auth/pick-fields';
import { Prisma } from '@generated/prisma';
import { Inject, Injectable, NotFoundException, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { FetchDataInput } from '../fetch-data.input';
import { listOrderBy, ListSorts } from '../list-order';
import { requireOrganization } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { CreateParentInput } from './dto/create-parent.input';
import { UpdateParentInput } from './dto/update-parent.input';

export const PARENT_NOT_FOUND = 'Acudiente no encontrado';
export const STUDENT_NOT_FOUND = 'Estudiante no encontrado';

/** A parent's profile: the columns a request may set, by staff or by the parent. */
const PARENT_FIELDS = [
  'firstName',
  'middleName',
  'fatherName',
  'motherName',
  'documentId',
  'phone',
  'email',
  'relationship',
  'occupation',
  'workPhone',
  'address',
] as const;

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
    // The organization is the caller's. A body never picks the household: a new guardian joins the household
    // of the first student they are linked to (PPL-002 FR .9).
    const organizationId = requireOrganization(this.request.user as AuthUserContext | undefined);
    const data = pickFields(createParentInput, PARENT_FIELDS);
    const studentIds = await this.studentsInOrganization(createParentInput.studentIds ?? []);
    const first = studentIds.length
      ? await this.prisma.student.findFirst({ where: { id: studentIds[0], organizationId }, select: { householdId: true } })
      : null;

    return this.prisma.parent.create({
      data: {
        ...data,
        organizationId,
        householdId: first?.householdId,
        students: studentIds.length ? { connect: studentIds.map((id) => ({ id })) } : undefined,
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
    // The household is changed through the student's link, never from a body.
    const data = pickFields(updateParentInput, PARENT_FIELDS);
    await this.assertParentInOrganization(id);
    const { studentIds } = updateParentInput;

    return this.prisma.parent.update({
      where: { id },
      data:
        studentIds === undefined
          ? data
          : { ...data, students: { set: (await this.studentsInOrganization(studentIds)).map((s) => ({ id: s })) } },
      include: { students: true },
    });
  }

  async remove(id: string) {
    await this.assertParentInOrganization(id);
    return this.prisma.parent.delete({ where: { id } });
  }

  /** 404 unless the parent is one of the caller's organization. */
  private async assertParentInOrganization(id: string): Promise<void> {
    const found = await this.prisma.parent.findFirst({
      where: { id: requireText(id, 'id'), organizationId: this.organizationId() },
      select: { id: true },
    });
    if (!found) throw new NotFoundException(PARENT_NOT_FOUND);
  }

  /** The ids sent, once each; 404 unless every one is a student of the caller's organization. */
  private async studentsInOrganization(value: unknown): Promise<string[]> {
    const ids = requireIds(value, 'studentIds');
    if (ids.length) {
      const found = await this.prisma.student.count({ where: { id: { in: ids }, organizationId: this.organizationId() } });
      if (found !== ids.length) throw new NotFoundException(STUDENT_NOT_FOUND);
    }
    return ids;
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
      where: { id: requireText(parentId, 'id'), userId },
    });

    return this.prisma.parent.update({
      where: { id: parent.id },
      // Only the profile's own fields are saved.
      data: pickFields(data, PARENT_FIELDS),
      include: { students: true },
    });
  }
}
