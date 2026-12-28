import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { apiError } from './errors/api-error';
import { isLanguage, Language } from './language/language';
import { PrismaService } from './prisma.service';

/**
 * Interface for the user context expected by services.
 * This maintains backward compatibility with the old JWT payload.
 */
export interface AuthUserContext {
  userId: string;
  organizationId: string | null;
  role: string;
  permissions?: string[];
  /** The user's own language choice (LOC-001), for the texts written for them. */
  language?: Language;
}

/** Express request augmented by better-auth and JWT guard. */
export type AuthenticatedRequest = Request & {
  user?: AuthUserContext;
  session?: unknown;
};

/** Resolves Express `req` for HTTP controllers and WebSocket handlers. */
export function getRequestFromExecutionContext(context: ExecutionContext): AuthenticatedRequest {
  return context.switchToHttp().getRequest<AuthenticatedRequest>();
}

// ---------------------------------------------------------------------------
// Decorator: mark routes as public (no auth required)
// ---------------------------------------------------------------------------
export const IS_PUBLIC_KEY = 'isPublic';
export const AllowAnonymous = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Public = AllowAnonymous;

// ---------------------------------------------------------------------------
// Decorator: require specific permissions (OR logic – any match passes)
// ---------------------------------------------------------------------------
export const PERMISSIONS_KEY = 'requiredPermissions';
export const RequirePermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);

// ---------------------------------------------------------------------------
// Decorator: require specific roles (OR logic – any match passes)
// ---------------------------------------------------------------------------
export const ROLES_KEY = 'requiredRoles';
export const RequireRoles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

// Re-export Session decorator from nestjs-better-auth
export { Session } from '@thallesp/nestjs-better-auth';
export type { UserSession } from '@thallesp/nestjs-better-auth';

/**
 * Resolves a Better Auth session from a bearer session token (MOB-001, BR-MOB-001.2). The mobile app
 * has no cookie jar, so it sends its session token as `Authorization: Bearer <token>`; Better Auth's
 * `bearer` plugin turns it back into the session. Provided by `AuthModule` under this token so the
 * guard doesn't import better-auth itself (its ESM build can't load in the Jest setup).
 */
export const BEARER_SESSION_RESOLVER = 'BEARER_SESSION_RESOLVER';

export interface BearerSession {
  userId: string;
  /** Decided on the server (`POST /v1/organizations/active`), never by the client (BR-MOB-001.3). */
  activeOrganizationId: string | null;
}

export interface BearerSessionResolver {
  /** The session for an `Authorization` header value, or null when it is unknown or expired. */
  resolve(authorization: string): Promise<BearerSession | null>;
}

/** The web app's legacy access token is a JWT (three dot-separated parts); session tokens are not. */
function isJwt(token: string): boolean {
  return token.split('.').length === 3;
}

interface JwtPayload {
  userId: string;
  role: string;
  organizationId: string | null;
  permissions: string[];
}

// ---------------------------------------------------------------------------
// BetterAuthGuard – authenticates user and populates req.user
// ---------------------------------------------------------------------------
@Injectable()
export class BetterAuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private moduleRef: ModuleRef,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Registered as a global APP_GUARD, so it also sees WebSocket handlers. Gateways
    // authenticate the socket in handleConnection (see *-ws-auth.service.ts); only HTTP is handled here.
    if (context.getType() !== 'http') {
      return true;
    }

    // Check if route is marked as public
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = getRequestFromExecutionContext(context);

    // Already authenticated earlier in this request (global guard + controller-level
    // @UseGuards(BetterAuthGuard)); skip the duplicate user/permissions lookup.
    if (request.user?.userId) {
      return true;
    }

    // Check for session from better-auth
    const session = request.session as
      | { user?: { id: string }; activeOrganizationId?: string | null }
      | undefined;

    // If we have a better-auth session, populate req.user
    if (session?.user) {
      const sessionUser = session.user;
      const prisma = this.moduleRef.get(PrismaService, { strict: false });
      const dbUser = await prisma.user.findUnique({
        where: { id: sessionUser.id },
        include: {
          role: { include: { permissions: true } },
        },
      });

      if (!dbUser || isDisabled(dbUser)) {
        throw new UnauthorizedException(apiError('access.userNotFound'));
      }

      request.user = {
        userId: dbUser.id,
        organizationId: session.activeOrganizationId || dbUser.organizationId,
        role: dbUser.role?.name || 'member',
        permissions: dbUser.role?.permissions?.map((p) => p.descriptiveId) || [],
        ...ownLanguage(dbUser),
      } as AuthUserContext;

      return true;
    }

    // Check for JWT token in Authorization header (backward compatibility)
    const authHeader = request.headers.authorization;

    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      if (!isJwt(token)) {
        return this.authenticateSessionToken(request, authHeader);
      }
      try {
        const decoded = jwt.verify(token, process.env['JWT_SECRET'] || '') as JwtPayload;

        // Fetch fresh user data from database
        const prisma = this.moduleRef.get(PrismaService, { strict: false });
        const dbUser = await prisma.user.findUnique({
          where: { id: decoded.userId },
          include: {
            role: { include: { permissions: true } },
          },
        });

        if (!dbUser || isDisabled(dbUser)) {
          throw new UnauthorizedException(apiError('access.userNotFound'));
        }

        request.user = {
          userId: dbUser.id,
          organizationId: dbUser.organizationId,
          role: dbUser.role?.name || 'member',
          permissions: dbUser.role?.permissions?.map((p) => p.descriptiveId) || [],
          ...ownLanguage(dbUser),
        } as AuthUserContext;

        return true;
      } catch {
        throw new UnauthorizedException(apiError('access.invalidToken'));
      }
    }

    throw new UnauthorizedException(apiError('access.notAuthenticated'));
  }

  /**
   * Mobile (BR-MOB-001.2): a Better Auth session token sent as a bearer token. Only the
   * `Authorization` header is passed on, so cookies never authenticate a request here and the web
   * app's JWT path is unchanged. The organization comes from the session (BR-MOB-001.3).
   */
  private async authenticateSessionToken(request: AuthenticatedRequest, authorization: string): Promise<boolean> {
    const resolver = this.moduleRef.get<BearerSessionResolver>(BEARER_SESSION_RESOLVER, { strict: false });
    const session = await resolver.resolve(authorization).catch(() => null);
    if (!session) {
      throw new UnauthorizedException(apiError('access.invalidSession'));
    }

    const prisma = this.moduleRef.get(PrismaService, { strict: false });
    const dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        role: { include: { permissions: true } },
      },
    });
    if (!dbUser || isDisabled(dbUser)) {
      throw new UnauthorizedException(apiError('access.userNotFound'));
    }

    request.user = {
      userId: dbUser.id,
      organizationId: session.activeOrganizationId || dbUser.organizationId,
      role: dbUser.role?.name || 'member',
      permissions: dbUser.role?.permissions?.map((p) => p.descriptiveId) || [],
      ...ownLanguage(dbUser),
    } as AuthUserContext;
    return true;
  }
}

/** `req.user.language`, set only for a user who chose one. */
function ownLanguage({ language }: { language?: unknown }): { language?: Language } {
  return isLanguage(language) ? { language } : {};
}

/**
 * A banned account (a deleted one, BR-MOB-001.10, among others) authenticates nothing, whatever
 * token it still holds. A ban with a past `banExpires` has lapsed.
 */
function isDisabled(user: { banned: boolean; banExpires: Date | null }, now = new Date()): boolean {
  return user.banned && (!user.banExpires || user.banExpires > now);
}

/**
 * @deprecated Use BetterAuthGuard instead
 * Legacy JWT guard for backward compatibility during migration
 */
export class JwtAuthGuard extends BetterAuthGuard {}

// ---------------------------------------------------------------------------
// PermissionsGuard – checks @RequirePermissions() metadata
// ---------------------------------------------------------------------------
/** Role names that pass every permission check, whatever their stored permission rows hold. */
export const PERMISSION_BYPASS_ROLES: readonly string[] = ['ORG_ADMIN', 'ADMIN', 'SYSADMIN'];

/** Whether the role name gets `PermissionsGuard`'s bypass (and so counts as holding every permission). */
export function hasPermissionBypass(role: string | null | undefined): boolean {
  return PERMISSION_BYPASS_ROLES.includes((role ?? '').toUpperCase());
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No permissions required – allow access
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = getRequestFromExecutionContext(context);
    const user = request.user as AuthUserContext;

    if (!user?.userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }

    // Match dashboard `Auth.hasPermission`: ORG_ADMIN / ADMIN / SYSADMIN pass any permission check
    // when the role’s permission rows are missing newer entries (e.g. MANAGE_STORE).
    if (hasPermissionBypass(user.role)) {
      return true;
    }

    const userPermissions = user.permissions ?? [];

    // OR logic: user needs at least one of the required permissions
    const hasPermission = requiredPermissions.some((perm) => userPermissions.includes(perm));

    if (!hasPermission) {
      throw new ForbiddenException(apiError('access.missingPermissions'));
    }

    return true;
  }
}

// ---------------------------------------------------------------------------
// RoleGuard – checks @RequireRoles() metadata
// ---------------------------------------------------------------------------
@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // No roles required – allow access
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = getRequestFromExecutionContext(context);
    const user = request.user as AuthUserContext;

    if (!user?.userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }

    const hasRole = requiredRoles.some((role) => user.role?.toUpperCase() === role.toUpperCase());

    if (!hasRole) {
      throw new ForbiddenException(apiError('access.missingRole'));
    }

    return true;
  }
}
