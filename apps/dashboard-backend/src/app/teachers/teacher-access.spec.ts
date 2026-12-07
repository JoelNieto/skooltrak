import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

// The `@/auth` barrel pulls in better-auth's ESM build, which this Jest setup can't parse. Serve
// the guards, decorators and Perm enum from source, plus the two helpers the service imports.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  OnboardingStep: { COMPLETED: 'COMPLETED' },
  sendUserInvitation: jest.fn(),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {}, PaginatedResponseDto: class {} }));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));
jest.mock('@generated/prisma', () => ({ PrismaClient: class {}, Prisma: {}, EnrollmentSource: { PLAN: 'PLAN', MANUAL: 'MANUAL' } }));

import { readFileSync } from 'fs';
import { join } from 'path';
import { OMITTED_BY_DEFAULT } from '../prisma.service';
import { PERMISSIONS_KEY } from '@/auth';
import { TeachersController } from './teachers.controller';
import { EMAIL_IN_OTHER_ORGANIZATION, TeachersService } from './teachers.service';

/**
 * The teachers API stays in the caller's organization, never takes over another organization's
 * account, and returns personal details only on the teacher's profile.
 */
const teachers = [
  { id: 'T1', organizationId: 'org-1' },
  { id: 'T9', organizationId: 'org-2' },
];
const prisma = {
  teacher: {
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) => teachers.find((t) => t.id === where.id) ?? null),
  },
};
const user = (role: string, organizationId = 'org-1') => ({ user: { userId: 'u', role, organizationId } }) as never;
const admin = user('ORG_ADMIN');

function controller() {
  const service = {
    create: jest.fn(async (input: object) => ({ ...input, firstName: 'A', fatherName: 'B' })),
    findManyByOrganizationId: jest.fn(async () => []),
    findProfile: jest.fn(async () => ({ id: 'T1', firstName: 'A', middleName: '', fatherName: 'B', motherName: '' })),
    update: jest.fn(async () => ({ id: 'T1', firstName: 'A', fatherName: 'B' })),
    remove: jest.fn(async () => ({})),
  };
  return { service, controller: new TeachersController(service as never, prisma as never) };
}

describe('Teacher access', () => {
  it('GET me returns the caller\'s own teacher id, scoped to their organization', async () => {
    const findFirst = jest.fn(async ({ where }: { where: { userId: string; organizationId: string } }) =>
      where.userId === 'u-teach' && where.organizationId === 'org-1' ? { id: 'T1' } : null,
    );
    const c = new TeachersController({} as never, { teacher: { findFirst } } as never);
    const as = (userId: string, role: string, organizationId = 'org-1') => ({ user: { userId, role, organizationId } }) as never;
    await expect(c.findMine(as('u-teach', 'TEACHER'))).resolves.toEqual({ id: 'T1' });
    await expect(c.findMine(as('u-parent', 'PARENT'))).rejects.toThrow('No tienes un perfil docente.');
    // Same user, but their teacher record lives in another organization.
    await expect(c.findMine(as('u-teach', 'TEACHER', 'org-2'))).rejects.toThrow(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith({ where: { userId: 'u-teach', organizationId: 'org-2' }, select: { id: true } });
  });

  it('GET me needs no permission while the rest of the controller requires VIEW_TEACHERS', () => {
    const reflector = new Reflector();
    const perms = (fn: object) => reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [fn as never, TeachersController]);
    expect(perms(TeachersController.prototype.findMine)).toEqual([]);
    expect(perms(TeachersController.prototype.findOne)).toEqual(['VIEW_TEACHERS']);
  });

  it("reads and writes only the caller's organization's teachers", async () => {
    const { service, controller: c } = controller();
    await c.findOne(admin, 'T1');
    await c.update(admin, { id: 'T1' } as never);
    await c.remove(admin, 'T1');
    // The profile read is scoped by the service (teacher-profile.spec.ts), with the caller.
    expect(service.findProfile).toHaveBeenCalledWith((admin as { user: unknown }).user, 'T1');
    expect(service.update).toHaveBeenCalledWith('T1', { id: 'T1' }, (admin as { user: unknown }).user);
    expect(service.remove).toHaveBeenCalledTimes(1);

    await expect(c.update(admin, { id: 'T9' } as never)).rejects.toThrow(ForbiddenException);
    await expect(c.remove(admin, 'T9')).rejects.toThrow(ForbiddenException);
    await expect(c.findManyByOrganizationId(admin, 'org-2')).rejects.toThrow(ForbiddenException);
  });

  it("creates teachers in the caller's organization", async () => {
    const { service, controller: c } = controller();
    await c.create(admin, { email: 'a@b.c', organizationId: 'org-2' } as never);
    expect(service.create).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1' }));
  });

  it("refuses an email that belongs to another organization's account", async () => {
    const db = {
      role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-teacher', permissions: [] })) },
      organization: { findUnique: jest.fn(async () => ({ name: 'Org 1' })) },
      user: {
        findUnique: jest.fn(async () => ({ id: 'u9', organizationId: 'org-2', teacher: null })),
        update: jest.fn(),
      },
    };
    const service = new TeachersService(db as never, {} as never);
    await expect(service.create({ email: 'admin@org2.test', organizationId: 'org-1' } as never)).rejects.toThrow(
      new ConflictException(EMAIL_IN_OTHER_ORGANIZATION),
    );
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('keeps personal details out of every default read: they are not Teacher columns any more (BR .5)', () => {
    const schema = readFileSync(join(__dirname, '../../../../../prisma/schema.prisma'), 'utf8');
    const teacher = /model Teacher \{[\s\S]*?\n\}/.exec(schema)![0];
    for (const column of ['documentId', 'birthDate', 'address', 'phoneNumber', 'personalEmail']) {
      expect(teacher).not.toMatch(new RegExp(`^\\s+${column}\\s`, 'm'));
    }
    expect(teacher).toMatch(/^\s+private\s+TeacherPrivate\?/m);
    // A relation is never returned unless a query selects it, so no `omit` is needed.
    expect(OMITTED_BY_DEFAULT).not.toHaveProperty('teacher');
  });
});
