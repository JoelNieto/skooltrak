import { personName } from '@/shared';
import { BadRequestException, ForbiddenException, Inject, Injectable, Scope } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { Prisma } from '@generated/prisma';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { StoreBadge, StoreManagerPerson } from './entities/store-school-summary.entity';
import {
  assertCanOperate,
  isStoreAdmin,
  STORE_ADMINS_ONLY_MANAGERS,
  STORE_MANAGER_ROLES,
  StoreCaller,
} from './store-access';

export const NOT_A_STORE_MANAGER = 'Solo personal o docentes pueden ser encargados.';
/** BR-STO-001.9 / .18: orders still *Nuevo*. */
export const NEW_ORDER_STATUSES: ('PENDING' | 'CONFIRMED')[] = ['PENDING', 'CONFIRMED'];

const PERSON = {
  select: { id: true, name: true, firstName: true, lastName: true, email: true, role: { select: { name: true } } },
} as const;

/** STO-001-S03 (FR-STO-001.8): who runs each school's store, and the sidebar badge. */
@Injectable({ scope: Scope.REQUEST })
export class StoreManagersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REQUEST) private readonly request: Request,
  ) {}

  private get caller(): StoreCaller {
    return this.request.user as StoreCaller;
  }

  private get orgId(): string {
    const id = this.caller?.organizationId;
    if (!id) throw new ForbiddenException('Organización requerida.');
    return id;
  }

  /** The school's managers. Admins and the school's own managers read it; emails only for admins. */
  async list(schoolId: string): Promise<StoreManagerPerson[]> {
    await assertCanOperate(this.prisma, this.caller, schoolId);
    const rows = await this.prisma.storeManager.findMany({
      where: { schoolId },
      orderBy: { createdAt: 'asc' },
      select: { user: PERSON },
    });
    return rows.map((r) => this.toPerson(r.user));
  }

  /** Eligible people (BR .8) who aren't managers of the school yet. Admins only. */
  async candidates(schoolId: string): Promise<StoreManagerPerson[]> {
    await this.assertAdminOf(schoolId);
    const users = await this.prisma.user.findMany({
      where: { ...this.eligibleWhere(), storeManagerOf: { none: { schoolId } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      take: 200,
      ...PERSON,
    });
    return users.map((u) => this.toPerson(u));
  }

  /** BR .8: a user of the organization whose role is STAFF or TEACHER (400). Adding twice changes nothing. */
  async add(schoolId: string, userId: string): Promise<StoreManagerPerson[]> {
    await this.assertAdminOf(schoolId);
    const eligible = await this.prisma.user.count({ where: { id: userId, ...this.eligibleWhere() } });
    if (!eligible) throw new BadRequestException(NOT_A_STORE_MANAGER);
    await this.prisma.storeManager.upsert({
      where: { schoolId_userId: { schoolId, userId } },
      update: {},
      create: { schoolId, userId, addedById: this.caller.userId },
    });
    return this.list(schoolId);
  }

  /** Removing a manager takes their access away at once. */
  async remove(schoolId: string, userId: string): Promise<StoreManagerPerson[]> {
    await this.assertAdminOf(schoolId);
    await this.prisma.storeManager.deleteMany({ where: { schoolId, userId } });
    return this.list(schoolId);
  }

  /** BR-STO-001.18: the stores the caller manages and their orders still *Nuevo*. */
  async badge(): Promise<StoreBadge> {
    const where: Prisma.SchoolWhereInput = {
      organizationId: this.orgId,
      ...(isStoreAdmin(this.caller) ? {} : { storeManagers: { some: { userId: this.caller.userId } } }),
    };
    const [schools, newOrders] = await Promise.all([
      this.prisma.school.count({ where }),
      this.prisma.storeOrder.count({ where: { school: where, status: { in: NEW_ORDER_STATUSES } } }),
    ]);
    return { schools, newOrders };
  }

  /** The school is in the caller's organization (403) and the caller is the administration (403). */
  private async assertAdminOf(schoolId: string): Promise<void> {
    await assertCanOperate(this.prisma, this.caller, schoolId);
    if (!isStoreAdmin(this.caller)) throw new ForbiddenException(STORE_ADMINS_ONLY_MANAGERS);
  }

  private eligibleWhere(): Prisma.UserWhereInput {
    return { organizationId: this.orgId, banned: false, role: { name: { in: STORE_MANAGER_ROLES } } };
  }

  private toPerson(u: Prisma.UserGetPayload<typeof PERSON>): StoreManagerPerson {
    return {
      userId: u.id,
      name: personName(u),
      email: isStoreAdmin(this.caller) ? u.email : null,
      role: u.role?.name ?? null,
    };
  }
}
