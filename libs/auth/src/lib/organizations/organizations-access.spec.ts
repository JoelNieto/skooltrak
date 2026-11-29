import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../better-auth', () => ({ auth: { api: {} } }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('../resend.service', () => ({}));

import { AuthSessionController } from '../auth-session.controller';
import { RoleGuard } from '../auth.guard';
import { OrganizationsController } from './organizations.controller';

function contextFor(handler: unknown, role: string) {
  return {
    getHandler: () => handler,
    getClass: () => OrganizationsController,
    switchToHttp: () => ({ getRequest: () => ({ user: { userId: 'u', role, organizationId: 'org-1' } }) }),
  } as never;
}

/** IAM-001-S02, BR-IAM-001.1: organization CRUD is platform-only. */
describe('OrganizationsController CRUD is SYSADMIN-only @FR-IAM-001.17', () => {
  const guard = new RoleGuard(new Reflector());
  const p = OrganizationsController.prototype;
  const crud = { create: p.create, findAll: p.findAll, findOne: p.findOne, update: p.update, remove: p.remove };

  it.each(Object.keys(crud))('%s refuses ORG_ADMIN, ADMIN and TEACHER with 403', (name) => {
    const handler = crud[name as keyof typeof crud];
    for (const role of ['ORG_ADMIN', 'ADMIN', 'TEACHER']) {
      expect(() => guard.canActivate(contextFor(handler, role))).toThrow(ForbiddenException);
    }
    expect(guard.canActivate(contextFor(handler, 'SYSADMIN'))).toBe(true);
  });

  it('leaves the better-auth invitation and member routes without a role requirement', () => {
    for (const handler of [p.acceptInvitation, p.listMembers, p.setActiveOrganization]) {
      expect(guard.canActivate(contextFor(handler, 'TEACHER'))).toBe(true);
    }
  });
});

/** IAM-001-S02, BR-IAM-001.3: self-service organization creation is closed. */
describe('POST /auth/create-school-with-organization @FR-IAM-001.17', () => {
  it('always refuses with 403 and touches nothing', () => {
    const authService = new Proxy({}, { get: () => vi.fn() });
    const controller = new AuthSessionController(authService as never);
    expect(() => controller.createSchoolWithOrganization()).toThrow(
      new ForbiddenException('La creación de organizaciones es por invitación.'),
    );
  });
});
