import type { AuthUserContext } from '@/auth';
import { Perm } from '@/auth';
import { Prisma } from '@generated/prisma';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { HOUSEHOLD_INCOMPLETE, HOUSEHOLD_NOT_FOUND, STUDENT_DENIED, StudentsService } from '../students/students.service';
import { HouseholdInput, UpdateHouseholdInput } from './dto/household.input';
import type { Household, HouseholdGuardian, HouseholdSummary } from './entities/household.entity';

export const HOUSEHOLD_DENIED = 'No tienes acceso a este hogar';
/** The picker shows the best matches only. */
export const SEARCH_LIMIT = 20;

const ADMIN_ROLES = new Set(['ORG_ADMIN', 'ADMIN', 'SYSADMIN']);
/** Roles with their own row of the student matrix; any other role reaches the `staff` row through MANAGE_STUDENTS. */
const FIXED_ROLES = new Set(['TEACHER', 'STUDENT', 'PARENT']);

/**
 * What the caller may do with households (PPL-001 matrix, "Family address and phones"): admins of the organization
 * edit, staff with MANAGE_STUDENTS view, nobody else reaches these endpoints. Guardians, students and teachers read
 * the household only through a student's profile, where `sections.household` decides.
 */
export function householdAccess(user: AuthUserContext | undefined): 'edit' | 'view' | null {
  if (!user?.userId || !user.organizationId) return null;
  const role = user.role?.toUpperCase() ?? '';
  if (ADMIN_ROLES.has(role)) return 'edit';
  if (!FIXED_ROLES.has(role) && user.permissions?.includes(Perm.MANAGE_STUDENTS)) return 'view';
  return null;
}

const GUARDIAN_SELECT = { id: true, firstName: true, fatherName: true, relationship: true } satisfies Prisma.ParentSelect;

function guardianOf(parent: { id: string; firstName: string; fatherName: string; relationship: string }): HouseholdGuardian {
  return { id: parent.id, name: `${parent.firstName} ${parent.fatherName}`, relationship: parent.relationship };
}

/** Each word of the search must match the household name, a guardian's name or a student's name. */
function searchWhere(search: string | undefined): Prisma.HouseholdWhereInput {
  const tokens = (search ?? '').trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return {};
  return {
    AND: tokens.map((token) => {
      const contains = { contains: token, mode: 'insensitive' } as const;
      const person = [{ firstName: contains }, { fatherName: contains }, { motherName: contains }];
      return {
        OR: [
          { name: contains },
          { parents: { some: { OR: person } } },
          { students: { some: { parents: { some: { OR: person } } } } },
          { students: { some: { OR: [...person, { preferredName: contains }] } } },
        ],
      };
    }),
  };
}

/**
 * Households (PPL-002 FR .9, BR .4): the family address and home phone shared by siblings across the organization's
 * schools. Everything is scoped to the caller's organization; another organization's household is a 404.
 */
@Injectable({ scope: Scope.REQUEST })
export class HouseholdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly students: StudentsService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private caller(): { user: AuthUserContext; organizationId: string; access: 'edit' | 'view' } {
    const user = (this.request as { user?: AuthUserContext } | undefined)?.user;
    const access = householdAccess(user);
    if (!user || !access) throw new ForbiddenException(HOUSEHOLD_DENIED);
    return { user, organizationId: user.organizationId!, access };
  }

  async findOne(id: string): Promise<Household> {
    const { organizationId, access } = this.caller();
    return this.read(id, organizationId, access);
  }

  private async read(id: string, organizationId: string, access: 'edit' | 'view'): Promise<Household> {
    const household = await this.prisma.household.findFirst({
      where: { id, organizationId },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        addressNeedsReview: true,
        parents: { select: GUARDIAN_SELECT, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!household) throw new NotFoundException(HOUSEHOLD_NOT_FOUND);
    const { parents, ...rest } = household;
    return {
      ...rest,
      access,
      students: await this.students.householdStudents(id, organizationId),
      guardians: parents.map(guardianOf),
    };
  }

  /** `PUT`: only what is sent changes; saving the address clears *Revisar dirección*. Admins only. */
  async update(id: string, input: UpdateHouseholdInput): Promise<Household> {
    const { organizationId, access } = this.caller();
    await this.save(this.prisma, id, input);
    return this.read(id, organizationId, access);
  }

  /**
   * The write behind `update`, on `db`: applying a guardian's change request (PPL-002 FR .13) runs it in the request's
   * transaction, so the address changes for every sibling or nothing does. Same rules: admins of the household's
   * organization only, a name can't be blanked.
   */
  async save(db: Prisma.TransactionClient | PrismaService, id: string, input: UpdateHouseholdInput): Promise<void> {
    const { organizationId, access } = this.caller();
    if (access !== 'edit') throw new ForbiddenException(STUDENT_DENIED);
    const found = await db.household.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException(HOUSEHOLD_NOT_FOUND);
    if (input.name !== undefined && !input.name.trim()) throw new BadRequestException(HOUSEHOLD_INCOMPLETE);
    await db.household.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.address !== undefined ? { address: input.address.trim(), addressNeedsReview: false } : {}),
        ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
      },
      select: { id: true },
    });
  }

  /** `POST`: a new household in the caller's organization; a name and an address are required. */
  async create(input: HouseholdInput): Promise<Household> {
    const { organizationId, access } = this.caller();
    if (!input?.name?.trim() || !input.address?.trim()) throw new BadRequestException(HOUSEHOLD_INCOMPLETE);
    const { id } = await this.prisma.household.create({
      data: { organizationId, name: input.name.trim(), address: input.address.trim(), phone: input.phone?.trim() ?? '' },
      select: { id: true },
    });
    return this.read(id, organizationId, access);
  }

  /** `GET ?search=`: households of the organization by their name, a guardian or a student, for the picker. */
  async search(search: string | undefined): Promise<HouseholdSummary[]> {
    const { organizationId } = this.caller();
    const rows = await this.prisma.household.findMany({
      where: { organizationId, ...searchWhere(search) },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        addressNeedsReview: true,
        // Callers here are admins and staff with MANAGE_STUDENTS, who open every student of the organization.
        students: { select: { id: true, firstName: true, fatherName: true }, orderBy: [{ firstName: 'asc' }, { fatherName: 'asc' }] },
        parents: { select: GUARDIAN_SELECT, orderBy: { createdAt: 'asc' } },
      },
      orderBy: { name: 'asc' },
      take: SEARCH_LIMIT,
    });
    return rows.map(({ students, parents, ...household }) => ({
      ...household,
      students: students.map((s) => ({ id: s.id, name: `${s.firstName} ${s.fatherName}` })),
      guardians: parents.map(guardianOf),
    }));
  }
}
