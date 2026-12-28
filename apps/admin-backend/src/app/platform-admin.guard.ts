import { AuthenticatedRequest, BetterAuthGuard, IS_PUBLIC_KEY } from '@/auth';
import { apiError } from '@/auth/errors';
import { ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';

/**
 * App-wide guard: platform admins only, unless the route is marked @AllowAnonymous().
 *
 * Nest runs the APP_GUARDs of the root module before those of its imports, so this one runs before
 * AuthModule's BetterAuthGuard. It therefore authenticates through the inherited guard first
 * instead of relying on the registration order; the later global guard sees `req.user` and skips.
 */
@Injectable()
export class PlatformAdminGuard extends BetterAuthGuard {
  readonly #reflector: Reflector;

  constructor(reflector: Reflector, moduleRef: ModuleRef) {
    super(reflector, moduleRef);
    this.#reflector = reflector;
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);

    const isPublic = this.#reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic || context.getType() !== 'http') {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (user?.role.toUpperCase() !== 'SYSADMIN') {
      throw new ForbiddenException(apiError('access.platformAdminsOnly'));
    }
    return true;
  }
}
