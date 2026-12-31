import { AuthUserContext, Language, resolveLanguage } from '@/auth';
import { apiError } from '@/auth/errors';
import { InboxCategory, InboxCategoryOption, personName } from '@/shared';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { requireSchoolAdmin } from './communication-access';

/** COM-004 FR .16: every school starts with these, in this order, none with a default assignee. */
export const DEFAULT_INBOX_CATEGORIES: Record<Language, readonly string[]> = {
  es: ['Pagos y estado de cuenta', 'Matrícula y documentos', 'Horarios y calendario', 'Transporte', 'Otros'],
  en: ['Payments and account statement', 'Enrollment and documents', 'Schedules and calendar', 'Transportation', 'Other'],
};


const PERSON = { select: { id: true, name: true, firstName: true, lastName: true } } as const;

/**
 * COM-004 FR .16: the school's categories, creating the defaults the first time they're needed. That
 * covers new schools and the ones that existed before categories, without touching how schools are
 * created. Safe to run twice at once: names are unique per school.
 *
 * BR-LOC-001.4: many people read them, so they are written in the organization's default language.
 * Once stored they stay as written.
 */
export async function ensureInboxCategories(prisma: PrismaService, schoolId: string): Promise<void> {
  if (await prisma.schoolInboxCategory.count({ where: { schoolId } })) return;
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { organization: { select: { defaultLanguage: true } } },
  });
  const names = DEFAULT_INBOX_CATEGORIES[resolveLanguage(null, school?.organization.defaultLanguage)];
  await prisma.schoolInboxCategory.createMany({
    data: names.map((name, position) => ({ schoolId, name, position })),
    skipDuplicates: true,
  });
}

/** COM-004 FR .16, BR .13: admins manage each school's inbox categories. */
@Injectable()
export class InboxCategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUserContext | undefined, schoolId: string): Promise<InboxCategory[]> {
    await requireSchoolAdmin(this.prisma, user, schoolId);
    await ensureInboxCategories(this.prisma, schoolId);
    const rows = await this.prisma.schoolInboxCategory.findMany({
      where: { schoolId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      include: { defaultAssignee: PERSON, _count: { select: { conversations: true } } },
    });
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      position: c.position,
      active: c.active,
      defaultAssignee: c.defaultAssignee ? { id: c.defaultAssignee.id, name: personName(c.defaultAssignee) } : null,
      conversations: c._count.conversations,
    }));
  }

  async create(
    user: AuthUserContext | undefined,
    schoolId: string,
    input: { name: string; defaultAssigneeUserId?: string | null },
  ): Promise<InboxCategory[]> {
    await requireSchoolAdmin(this.prisma, user, schoolId);
    await ensureInboxCategories(this.prisma, schoolId);
    const name = this.validName(input.name);
    await this.assertUniqueName(schoolId, name);
    if (input.defaultAssigneeUserId) await this.assertHandler(schoolId, input.defaultAssigneeUserId);
    const last = await this.prisma.schoolInboxCategory.findFirst({
      where: { schoolId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    await this.prisma.schoolInboxCategory.create({
      data: {
        schoolId,
        name,
        position: (last?.position ?? -1) + 1,
        defaultAssigneeUserId: input.defaultAssigneeUserId || null,
      },
    });
    return this.list(user, schoolId);
  }

  /**
   * Rename, (de)activate, move up or down, or set / clear the default assignee. Deactivating keeps the
   * category on its conversations and hides it from parents; the last active one can't be (400).
   */
  async update(
    user: AuthUserContext | undefined,
    schoolId: string,
    categoryId: string,
    input: { name?: string; active?: boolean; move?: 'UP' | 'DOWN'; defaultAssigneeUserId?: string | null },
  ): Promise<InboxCategory[]> {
    await requireSchoolAdmin(this.prisma, user, schoolId);
    const category = await this.found(schoolId, categoryId);
    const data: { name?: string; active?: boolean; defaultAssigneeUserId?: string | null } = {};

    if (input.name !== undefined) {
      const name = this.validName(input.name);
      if (name !== category.name) await this.assertUniqueName(schoolId, name);
      data.name = name;
    }
    if (input.active === false && category.active) {
      const others = await this.prisma.schoolInboxCategory.count({
        where: { schoolId, active: true, id: { not: categoryId } },
      });
      if (!others) throw new BadRequestException(apiError('communication.lastActiveCategory'));
    }
    if (input.active !== undefined) data.active = input.active;
    if (input.defaultAssigneeUserId !== undefined) {
      if (input.defaultAssigneeUserId) await this.assertHandler(schoolId, input.defaultAssigneeUserId);
      data.defaultAssigneeUserId = input.defaultAssigneeUserId || null;
    }
    if (Object.keys(data).length) await this.prisma.schoolInboxCategory.update({ where: { id: categoryId }, data });
    if (input.move) await this.move(schoolId, categoryId, input.move);
    return this.list(user, schoolId);
  }

  /** BR .13: only a category nobody used can be deleted (409); and never the last active one (400). */
  async remove(user: AuthUserContext | undefined, schoolId: string, categoryId: string): Promise<InboxCategory[]> {
    await requireSchoolAdmin(this.prisma, user, schoolId);
    const category = await this.found(schoolId, categoryId);
    const used = await this.prisma.directConversation.count({ where: { categoryId } });
    if (used) throw new ConflictException(apiError('communication.categoryInUse'));
    if (category.active) {
      const others = await this.prisma.schoolInboxCategory.count({
        where: { schoolId, active: true, id: { not: categoryId } },
      });
      if (!others) throw new BadRequestException(apiError('communication.lastActiveCategory'));
    }
    await this.prisma.schoolInboxCategory.delete({ where: { id: categoryId } });
    return this.list(user, schoolId);
  }

  /** The school's categories for staff who handle it: all of them for the filter, active ones to move to. */
  async options(schoolId: string): Promise<InboxCategoryOption[]> {
    await ensureInboxCategories(this.prisma, schoolId);
    return this.prisma.schoolInboxCategory.findMany({
      where: { schoolId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, active: true },
    });
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private validName(raw: string): string {
    const name = (raw ?? '').trim();
    if (!name || name.length > 40) throw new BadRequestException(apiError('communication.categoryNameLength', { min: 1, max: 40 }));
    return name;
  }

  private async assertUniqueName(schoolId: string, name: string) {
    const taken = await this.prisma.schoolInboxCategory.count({
      where: { schoolId, name: { equals: name, mode: 'insensitive' } },
    });
    if (taken) throw new ConflictException(apiError('communication.categoryNameTaken'));
  }

  /** BR .13: a default assignee is one of the school's handlers. */
  private async assertHandler(schoolId: string, userId: string) {
    const handler = await this.prisma.schoolInboxHandler.count({ where: { schoolId, userId } });
    if (!handler) throw new BadRequestException(apiError('communication.notSchoolHandler'));
  }

  private async found(schoolId: string, categoryId: string) {
    const category = await this.prisma.schoolInboxCategory.findFirst({ where: { id: categoryId, schoolId } });
    if (!category) throw new NotFoundException(apiError('communication.categoryNotFound'));
    return category;
  }

  /** Swaps the category with its neighbour; positions are renumbered 0..n so gaps never build up. */
  private async move(schoolId: string, categoryId: string, direction: 'UP' | 'DOWN') {
    const rows = await this.prisma.schoolInboxCategory.findMany({
      where: { schoolId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: { id: true },
    });
    const ids = rows.map((r) => r.id);
    const i = ids.indexOf(categoryId);
    const j = direction === 'UP' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await this.prisma.$transaction(
      ids.map((id, position) => this.prisma.schoolInboxCategory.update({ where: { id }, data: { position } })),
    );
  }
}
