import { AuthenticatedRequest, BetterAuthGuard, PermissionsGuard } from '@/auth';
import { MyOrganization } from '@/shared';
import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MeService } from './me.service';

/** The caller's own account data for the mobile app (MOB-001). Any signed-in user; self only. */
@ApiTags('me')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@Controller('v1/me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get('organizations')
  @ApiOperation({
    summary: 'Organizations where the caller has linked children, each with those schools and their branding',
  })
  organizations(@Req() req: AuthenticatedRequest): Promise<MyOrganization[]> {
    // The guard resolves the organization from the session (BR-MOB-001.3).
    return this.me.organizations(req.user, req.user?.organizationId ?? null);
  }
}
