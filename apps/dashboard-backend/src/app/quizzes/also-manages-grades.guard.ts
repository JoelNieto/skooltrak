import { AuthenticatedRequest, hasPermissionBypass, Perm } from '@/auth';
import { apiError } from '@/auth/errors';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * For the quiz routes that reach the gradebook: `MANAGE_GRADES` as well as the controller's
 * `MANAGE_QUIZZES`. `@RequirePermissions` passes with any one of those it lists, so both can't go there.
 */
@Injectable()
export class AlsoManagesGrades implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (hasPermissionBypass(user?.role) || user?.permissions?.includes(Perm.MANAGE_GRADES)) return true;
    throw new ForbiddenException(apiError('access.missingPermissions'));
  }
}
