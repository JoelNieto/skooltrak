import { AuthenticatedRequest, BetterAuthGuard, PermissionsGuard } from '@/auth';
import { AccountDeletionRequestView, MyOrganization } from '@/shared';
import { Controller, Delete, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccountDeletionService } from './account-deletion.service';
import { MeSchool } from './entities/me-school.entity';
import { MeService } from './me.service';

/** The caller's own account data for the mobile app (MOB-001). Any signed-in user; self only. */
@ApiTags('me')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@Controller('v1/me')
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Get('schools')
  @ApiOperation({ summary: "The schools of the caller's organization (sidebar), for any signed-in user" })
  @ApiOkResponse({ type: [MeSchool] })
  schools(@Req() req: AuthenticatedRequest): Promise<MeSchool[]> {
    return this.me.mySchools(req.user);
  }

  @Get('organizations')
  @ApiOperation({
    summary: 'Organizations where the caller has linked children, each with those schools and their branding',
  })
  organizations(@Req() req: AuthenticatedRequest): Promise<MyOrganization[]> {
    // The guard resolves the organization from the session (BR-MOB-001.3).
    return this.me.organizations(req.user, req.user?.organizationId ?? null);
  }

  @Get('account-deletion-request')
  @ApiOperation({ summary: "The caller's pending account deletion request, or null (FR-MOB-001.11)" })
  async deletionRequest(@Req() req: AuthenticatedRequest): Promise<AccountDeletionRequestView | null> {
    return this.deletion.pending(req.user);
  }

  @Post('account-deletion-request')
  @ApiOperation({ summary: 'Request deletion of the caller’s account, in 30 days; ends their app sessions (guardians only, FR-MOB-001.11)' })
  requestDeletion(@Req() req: AuthenticatedRequest): Promise<AccountDeletionRequestView> {
    return this.deletion.request(req.user);
  }

  @Delete('account-deletion-request')
  @HttpCode(204)
  @ApiOperation({ summary: "Cancel the caller's pending account deletion request (BR-MOB-001.9)" })
  cancelDeletion(@Req() req: AuthenticatedRequest): Promise<void> {
    return this.deletion.cancel(req.user);
  }
}
