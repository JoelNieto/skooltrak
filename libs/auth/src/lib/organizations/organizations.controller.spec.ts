import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../better-auth', () => ({ auth: { api: {} } }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('./organizations.service', () => ({ OrganizationsService: class {} }));

import { ROLES_KEY, RoleGuard } from '../auth.guard';
import { OrganizationsController } from './organizations.controller';

type Handler = (...args: never[]) => unknown;

const routes = OrganizationsController.prototype;

function contextFor(handler: Handler, user?: Record<string, unknown>) {
  return {
    getHandler: () => handler,
    getClass: () => OrganizationsController,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as never;
}

const userWith = (role: string) => ({ userId: 'u-1', role, organizationId: 'org-1' });

describe('organization management routes are for platform admins only', () => {
  const guard = new RoleGuard(new Reflector());

  describe.each<[string, Handler]>([
    ['POST /', routes.create],
    ['GET /', routes.findAll],
    ['GET /:id', routes.findOne],
    ['PATCH /', routes.update],
    ['DELETE /:id', routes.remove],
  ])('%s', (_route, handler) => {
    it('applies RoleGuard', () => {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(RoleGuard);
    });

    it('lets a SYSADMIN through', () => {
      expect(guard.canActivate(contextFor(handler, userWith('SYSADMIN')))).toBe(true);
    });

    it.each(['ORG_ADMIN', 'TEACHER', 'STUDENT', 'PARENT'])('refuses %s with 403', (role) => {
      expect(() => guard.canActivate(contextFor(handler, userWith(role)))).toThrow(ForbiddenException);
    });

    it('refuses an unauthenticated caller', () => {
      expect(() => guard.canActivate(contextFor(handler))).toThrow(UnauthorizedException);
    });
  });
});

describe('the other organization routes carry no role requirement', () => {
  const reflector = new Reflector();

  it.each<[string, Handler]>([
    ['POST /active', routes.setActiveOrganization],
    ['GET /invitations', routes.listInvitations],
    ['GET /members', routes.listMembers],
    ['POST /invite', routes.inviteMember],
    ['POST /invitations/:invitationId/cancel', routes.cancelInvitation],
    ['POST /invitations/:invitationId/accept', routes.acceptInvitation],
    ['POST /invitations/:invitationId/reject', routes.rejectInvitation],
    ['POST /members/remove', routes.removeMember],
    ['POST /members/role', routes.updateMemberRole],
  ])('%s', (_route, handler) => {
    expect(reflector.getAllAndOverride(ROLES_KEY, [handler, OrganizationsController])).toBeUndefined();
  });
});
