import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowAnonymous, BetterAuthGuard, RequireRoles, RoleGuard } from '../auth.guard';
import { auth as betterAuthInstance } from '../better-auth';
import { CreateOrganizationInput } from './dto/create-organization.input';
import { UpdateOrganizationInput } from './dto/update-organization.input';
import { Invitation, Member } from './entities/invitation.entity';
import { OrganizationsService } from './organizations.service';
import { Request } from 'express';
import { apiError } from '../errors/api-error';
import { requireText } from '../pick-fields';

/** Organization plugin methods are not always inferred on `auth.api` across better-auth versions. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const authApi = (betterAuthInstance as any).api;

/** Listing, reading, creating, updating and deleting organizations is for platform admins only (SYSADMIN). */
@ApiTags('organizations')
@Controller('v1/organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @UseGuards(BetterAuthGuard, RoleGuard)
  @RequireRoles('SYSADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create organization' })
  create(@Body() createOrganizationInput: CreateOrganizationInput) {
    return this.organizationsService.create(createOrganizationInput);
  }

  @Get()
  @UseGuards(BetterAuthGuard, RoleGuard)
  @RequireRoles('SYSADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List organizations' })
  findAll() {
    return this.organizationsService.findAll();
  }

  @Get('invitations')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List invitations' })
  async listInvitations(
    @Req() req: Request,
    @Query('organizationId') organizationId: string | null,
  ): Promise<Invitation[]> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    const response = await authApi.listInvitations({
      query: { organizationId: organizationId || undefined },
      headers,
    });
    return (response as Invitation[]) || [];
  }

  @Get('members')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List members' })
  async listMembers(
    @Req() req: Request,
    @Query('organizationId') organizationId: string | null,
  ): Promise<Member[]> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    const response = await authApi.listMembers({
      query: { organizationId: organizationId || undefined },
      headers,
    });
    const members = (response as { members?: Member[] })?.members || [];
    return members.map((m: Member & Record<string, unknown>) => ({
      id: m.id,
      organizationId: m.organizationId,
      userId: m.userId,
      role: m.role,
      createdAt: m.createdAt,
    })) as Member[];
  }

  @Post('invite')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invite member' })
  async inviteMember(
    @Req() req: Request,
    @Body() body: { email: string; role: string; organizationId?: string | null },
  ): Promise<Invitation> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    const role = body.role;
    const validRole = (['member', 'admin', 'owner'] as const).includes(role as 'member' | 'admin' | 'owner')
      ? (role as 'member' | 'admin' | 'owner')
      : 'member';
    const response = await authApi.createInvitation({
      body: {
        email: body.email,
        role: validRole,
        organizationId: body.organizationId || undefined,
      },
      headers,
    });
    return response as Invitation;
  }

  @Post('invitations/:invitationId/cancel')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel invitation' })
  async cancelInvitation(@Req() req: Request, @Param('invitationId') invitationId: string): Promise<boolean> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    await authApi.cancelInvitation({ body: { invitationId }, headers });
    return true;
  }

  @Post('invitations/:invitationId/accept')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Accept invitation' })
  async acceptInvitation(@Req() req: Request, @Param('invitationId') invitationId: string): Promise<boolean> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    await authApi.acceptInvitation({ body: { invitationId }, headers });
    return true;
  }

  @Post('invitations/:invitationId/reject')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Reject invitation' })
  async rejectInvitation(@Req() req: Request, @Param('invitationId') invitationId: string): Promise<boolean> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    await authApi.rejectInvitation({ body: { invitationId }, headers });
    return true;
  }

  @Post('members/remove')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove member' })
  async removeMember(
    @Req() req: Request,
    @Body() body: { memberIdOrEmail: string; organizationId?: string | null },
  ): Promise<boolean> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    await authApi.removeMember({
      body: {
        memberIdOrEmail: body.memberIdOrEmail,
        organizationId: body.organizationId || undefined,
      },
      headers,
    });
    return true;
  }

  @Post('members/role')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update member role' })
  async updateMemberRole(
    @Req() req: Request,
    @Body() body: { memberId: string; role: string; organizationId?: string | null },
  ): Promise<boolean> {
    const headers = new Headers();
    const cookies = req.headers.cookie;
    if (cookies) headers.set('cookie', cookies);
    await authApi.updateMemberRole({
      body: {
        memberId: body.memberId,
        role: body.role,
        organizationId: body.organizationId || undefined,
      },
      headers,
    });
    return true;
  }

  @Post('active')
  @UseGuards(BetterAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set active organization' })
  async setActiveOrganization(
    @Req() req: Request,
    @Body() body: { organizationId?: string | null },
  ): Promise<boolean> {
    // BR-MOB-001.3: refuse an organization the caller doesn't belong to before calling Better Auth,
    // which clears the session's active organization before it refuses.
    const userId = (req as Request & { user?: { userId?: string } }).user?.userId;
    if (!userId) throw new UnauthorizedException(apiError('access.notAuthenticated'));
    // Empty or null clears the active organization; anything else must name one.
    if (body.organizationId) requireText(body.organizationId, 'organizationId');
    if (body.organizationId && !(await this.organizationsService.isMember(userId, body.organizationId))) {
      throw new ForbiddenException(apiError('access.notOrganizationMember'));
    }
    const headers = new Headers();
    // MOB-001-S02: the mobile app's session travels as a bearer session token (not a JWT), which
    // Better Auth's bearer plugin reads. Then only that header is forwarded, so the session changed
    // is the one BetterAuthGuard authenticated, never a cookie the client also happens to hold.
    const authorization = req.headers.authorization;
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
    if (token && token.split('.').length !== 3) {
      headers.set('authorization', authorization as string);
    } else if (req.headers.cookie) {
      headers.set('cookie', req.headers.cookie);
    }
    try {
      await authApi.setActiveOrganization({
        body: { organizationId: body.organizationId },
        headers,
      });
    } catch (error) {
      // Better Auth refuses an organization the user isn't a member of (BR-MOB-001.3).
      const status = (error as { statusCode?: number; status?: number | string }).statusCode;
      if (status === 401) throw new UnauthorizedException(apiError('access.notAuthenticated'));
      if (status === 403 || status === 400) {
        throw new ForbiddenException(apiError('access.notOrganizationMember'));
      }
      throw error;
    }
    return true;
  }

  @Get(':id')
  @UseGuards(BetterAuthGuard, RoleGuard)
  @RequireRoles('SYSADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get organization by id' })
  findOne(@Param('id') id: string) {
    return this.organizationsService.findOne(id);
  }

  @Patch()
  @UseGuards(BetterAuthGuard, RoleGuard)
  @RequireRoles('SYSADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update organization' })
  update(@Body() updateOrganizationInput: UpdateOrganizationInput) {
    return this.organizationsService.update(updateOrganizationInput.id, updateOrganizationInput);
  }

  @Delete(':id')
  @UseGuards(BetterAuthGuard, RoleGuard)
  @RequireRoles('SYSADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete organization' })
  remove(@Param('id') id: string) {
    return this.organizationsService.remove(id);
  }
}
