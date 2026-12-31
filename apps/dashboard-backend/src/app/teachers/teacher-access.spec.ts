import { errorText } from '@/auth/errors';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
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
import { TeachersService } from './teachers.service';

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
  return { service, controller: new TeachersController(service as never, prisma as never, {} as never) };
}

describe('Teacher access', () => {
  it("GET me returns the caller's own profile, with the id first, scoped to their organization", async () => {
    const findOwn = jest.fn(async (user: { userId: string }) => {
      if (user.userId !== 'u-teach') throw new NotFoundException('No tienes un perfil docente.');
      return { id: 'T1', firstName: 'A', middleName: null, fatherName: 'B', motherName: null };
    });
    const c = new TeachersController({ findOwn } as never, {} as never, {} as never);
    const as = (userId: string, role: string, organizationId = 'org-1') => ({ user: { userId, role, organizationId } }) as never;
    // The sidebar and the profile page read only `id`: it stays at the top level.
    await expect(c.findMine(as('u-teach', 'TEACHER'))).resolves.toMatchObject({ id: 'T1', name: 'A B' });
    await expect(c.findMine(as('u-parent', 'PARENT'))).rejects.toThrow('No tienes un perfil docente.');
    expect(findOwn).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-teach' }), undefined);
  });

  it("GET me?as=family asks the service for the family preview; any other value is a 400", async () => {
    const findOwn = jest.fn(async () => ({ id: 'T1', firstName: 'A', middleName: null, fatherName: 'B', motherName: null, coursesSample: true }));
    const c = new TeachersController({ findOwn } as never, {} as never, {} as never);
    const req = { user: { userId: 'u-teach', role: 'TEACHER', organizationId: 'org-1' } } as never;
    await expect(c.findMine(req, 'family')).resolves.toMatchObject({ coursesSample: true });
    expect(findOwn).toHaveBeenCalledWith(expect.anything(), 'family');
    await expect(c.findMine(req, 'admin')).rejects.toThrow(BadRequestException);
  });

  it('GET me needs no permission while the rest of the controller requires VIEW_TEACHERS', () => {
    const reflector = new Reflector();
    const perms = (fn: object) => reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [fn as never, TeachersController]);
    expect(perms(TeachersController.prototype.findMine)).toEqual([]);
    expect(perms(TeachersController.prototype.updateMine)).toEqual([]);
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
    await expect(service.create({ email: 'admin@org2.test', organizationId: 'org-1' } as never)).rejects.toMatchObject({ status: 409, message: errorText('communication.emailUnavailable') });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ['without an organization', null],
    ['of the same organization without a teacher record', 'org-1'],
  ])('creates the teacher on an existing account %s', async (_, organizationId) => {
    const db = {
      role: { findFirstOrThrow: jest.fn(async () => ({ id: 'role-teacher', permissions: [] })) },
      organization: { findUnique: jest.fn(async () => ({ name: 'Org 1' })) },
      user: { findUnique: jest.fn(async () => ({ id: 'u9', organizationId, teacher: null })), update: jest.fn() },
      account: { findFirst: jest.fn(async () => null), create: jest.fn() },
      teacher: { create: jest.fn(async () => ({ id: 'T-new' })) },
      invitationStatus: { upsert: jest.fn() },
      onboardingAuditLog: { create: jest.fn() },
    };
    const service = new TeachersService(db as never, { user: { role: 'ORG_ADMIN', permissions: [] } } as never);
    await expect(service.create({ email: 'ana@x.test', organizationId: 'org-1' } as never)).resolves.toEqual({ id: 'T-new' });
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u9' }, data: expect.objectContaining({ organizationId: 'org-1' }) }),
    );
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
