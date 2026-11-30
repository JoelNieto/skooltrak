import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AddInboxHandlerInput, InviteStaffInput, SendDirectMessageInput } from './dto/communication.input';
import { InboxService } from './inbox.service';

/** COM-004: the school inbox (*Personal de la escuela*), for its handlers and admins. */
@ApiTags('communication')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.COMMUNICATION_INBOX)
@Controller('v1/communication/inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  @ApiQuery({ name: 'schoolId', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiOperation({ summary: 'Inbox conversations of the schools the caller handles (FR-COM-004.9)' })
  list(
    @Req() req: AuthenticatedRequest,
    @Query('schoolId') schoolId?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
  ) {
    return this.inbox.list(req.user, { schoolId: schoolId || undefined, q, page: Number(page) || 0 });
  }

  // Declared before `:id` so "schools" isn't read as an id.
  @Get('schools')
  @ApiOperation({ summary: 'Schools whose inbox the caller handles (BR-COM-004.6)' })
  schools(@Req() req: AuthenticatedRequest) {
    return this.inbox.schools(req.user);
  }

  @Get('schools/:schoolId/handlers')
  @ApiOperation({ summary: "A school's inbox handlers and who could be added, for admins (FR-COM-004.15)" })
  handlers(@Req() req: AuthenticatedRequest, @Param('schoolId') schoolId: string) {
    return this.inbox.handlers(req.user, schoolId);
  }

  @Post('schools/:schoolId/handlers')
  @ApiOperation({ summary: "Add a handler to a school's inbox, for admins (FR-COM-004.15)" })
  addHandler(
    @Req() req: AuthenticatedRequest,
    @Param('schoolId') schoolId: string,
    @Body() input: AddInboxHandlerInput,
  ) {
    return this.inbox.addHandler(req.user, schoolId, input.userId);
  }

  @Post('schools/:schoolId/invitations')
  @ApiOperation({ summary: "Invite office staff to a school's inbox, for admins (FR-COM-004.17)" })
  inviteStaff(@Req() req: AuthenticatedRequest, @Param('schoolId') schoolId: string, @Body() input: InviteStaffInput) {
    return this.inbox.inviteStaff(req.user, schoolId, input);
  }

  @Delete('schools/:schoolId/handlers/:userId')
  @ApiOperation({ summary: "Remove a handler from a school's inbox, for admins (FR-COM-004.15, BR-COM-004.6)" })
  removeHandler(
    @Req() req: AuthenticatedRequest,
    @Param('schoolId') schoolId: string,
    @Param('userId') userId: string,
  ) {
    return this.inbox.removeHandler(req.user, schoolId, userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'An inbox conversation with its messages (FR-COM-004.9)' })
  get(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inbox.get(req.user, id);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'A handler answers (FR-COM-004.11)' })
  send(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: SendDirectMessageInput) {
    return this.inbox.send(req.user, id, input.body);
  }
}
