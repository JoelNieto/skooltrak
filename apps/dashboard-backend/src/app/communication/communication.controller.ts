import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { apiError } from '@/auth/errors';
import { ChannelAttention, ChannelMembers, CommunicationUnread, CREATABLE_CHANNEL_SCOPES, CreatableChannelScopeKey } from '@/shared';
import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ChannelsService } from './channels.service';
import { DirectService } from './direct.service';
import { InboxService } from './inbox.service';
import { CreateChannelInput, CreateChannelPostInput, CreateChannelReplyInput, DirectPreferencesInput, ReportDirectInput, ResolveDirectReportInput, SendDirectMessageInput, StartDirectInput, StartInboxInput, StartTeacherDirectInput, UpdateChannelInput } from './dto/communication.input';

/**
 * BR-LOC-001.11: these answers carry labels in the request's language. Appended, so CORS's
 * `Vary: Origin` stays.
 */
function byLanguage(req: AuthenticatedRequest, res: Response): string | undefined {
  res.vary('Accept-Language');
  return req.headers['accept-language'];
}

/** COM-003: channels (one-to-many) and direct messages (staff ↔ parent). */
@ApiTags('communication')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.COMMUNICATION_VIEW)
@Controller('v1/communication')
export class CommunicationController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly direct: DirectService,
    private readonly inbox: InboxService,
  ) {}

  @Get('unread')
  @ApiOperation({ summary: 'Unread channel posts and direct messages (FR-COM-003.15)' })
  async unread(@Req() req: AuthenticatedRequest): Promise<CommunicationUnread> {
    const [channels, direct, inbox] = await Promise.all([
      this.channels.unreadCount(req.user),
      this.direct.unreadCount(req.user),
      // COM-004 FR .13
      this.inbox.badge(req.user),
    ]);
    return { channels, direct, inbox };
  }

  // ── Channels ────────────────────────────────────────────────────────────

  @Get('channels')
  @ApiOperation({ summary: 'Channels the caller manages or belongs to (FR-COM-003.11)' })
  listChannels(@Req() req: AuthenticatedRequest) {
    return this.channels.list(req.user);
  }

  @Get('channels/recent')
  @ApiQuery({ name: 'take', required: false })
  @ApiQuery({ name: 'studentId', required: false, description: 'A linked child: only the channels that reach them (BR-COM-005.9)' })
  @ApiOperation({ summary: 'Latest channel posts for home pages (FR-COM-003.16, COM-005 FR .19)' })
  recent(@Req() req: AuthenticatedRequest, @Query('take') take?: string, @Query('studentId') studentId?: string) {
    return this.channels.recent(req.user, take ? Number(take) : 5, studentId || undefined);
  }

  @Get('channels/attention')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiQuery({ name: 'take', required: false, type: Number, description: 'Waiting replies to list, 1–10 (default 3)' })
  @ApiOperation({ summary: 'Replies waiting for an answer and posts to confirm, for managers (COM-005 FR .13)' })
  attention(@Req() req: AuthenticatedRequest, @Query('take') take?: string): Promise<ChannelAttention> {
    const n = take === undefined || take === '' ? 3 : Number(take);
    if (!Number.isInteger(n) || n < 1 || n > 10) throw new BadRequestException(apiError('communication.takeRange', { min: 1, max: 10 }));
    return this.channels.attention(req.user, n);
  }

  @Get('channels/targets')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiQuery({ name: 'scope', enum: CREATABLE_CHANNEL_SCOPES })
  @ApiQuery({ name: 'schoolId', required: false })
  @ApiOperation({ summary: 'What the caller may target at a level (BR-COM-003.2)' })
  targets(@Req() req: AuthenticatedRequest, @Query('scope') scope: string, @Query('schoolId') schoolId?: string) {
    if (!(CREATABLE_CHANNEL_SCOPES as readonly string[]).includes(scope)) throw new BadRequestException(apiError('communication.invalidLevel'));
    return this.channels.targets(req.user, scope as CreatableChannelScopeKey, schoolId);
  }

  @Post('channels')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiOperation({ summary: 'Create a channel (FR-COM-003.1–.4)' })
  createChannel(@Req() req: AuthenticatedRequest, @Body() input: CreateChannelInput) {
    return this.channels.create(req.user, input);
  }

  @Get('channels/:id')
  @ApiOperation({ summary: 'A channel with its latest posts (FR-COM-003.7, .9)' })
  getChannel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.channels.get(req.user, id);
  }

  @Get('channels/:id/members')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiOperation({ summary: 'The students and parents with an account a channel reaches, for its managers (COM-005 FR .22)' })
  channelMembers(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<ChannelMembers> {
    return this.channels.members(req.user, id);
  }

  @Patch('channels/:id')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiOperation({ summary: 'Edit a channel or archive it (FR-COM-003.5)' })
  updateChannel(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: UpdateChannelInput) {
    return this.channels.update(req.user, id, input);
  }

  @Post('channels/:id/read')
  @ApiOperation({ summary: "Mark the channel's posts read (FR-COM-003.8)" })
  markChannelRead(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.channels.markRead(req.user, id);
  }

  @Post('channels/:id/posts')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiOperation({ summary: 'Publish a post (FR-COM-003.6)' })
  createPost(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: CreateChannelPostInput) {
    return this.channels.createPost(req.user, id, input);
  }

  @Delete('channels/:id/posts/:postId')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiOperation({ summary: 'Delete a post' })
  deletePost(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Param('postId') postId: string) {
    return this.channels.deletePost(req.user, id, postId);
  }

  @Post('channels/:id/posts/:postId/confirm')
  @ApiOperation({ summary: 'Confirm reading a post (FR-COM-003.8)' })
  confirm(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Param('postId') postId: string) {
    return this.channels.confirm(req.user, id, postId);
  }

  @Get('channels/:id/posts/:postId/receipts')
  @RequirePermissions(Perm.COMMUNICATION_CHANNELS)
  @ApiOperation({ summary: 'Who read and confirmed a post (FR-COM-003.9)' })
  receipts(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Param('postId') postId: string) {
    return this.channels.receipts(req.user, id, postId);
  }

  @Get('channels/:id/posts/:postId/replies')
  @ApiQuery({ name: 'member', required: false })
  @ApiOperation({ summary: 'Replies the caller may see (FR-COM-003.10)' })
  replies(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('postId') postId: string,
    @Query('member') member?: string,
  ) {
    return this.channels.replies(req.user, id, postId, member);
  }

  @Post('channels/:id/posts/:postId/replies')
  @ApiOperation({ summary: 'Reply to a post (FR-COM-003.10)' })
  reply(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('postId') postId: string,
    @Body() input: CreateChannelReplyInput,
  ) {
    return this.channels.reply(req.user, id, postId, input);
  }

  // ── Direct ──────────────────────────────────────────────────────────────

  @Get('direct')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: "The caller's direct conversations (FR-COM-003.14)" })
  listDirect(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    return this.direct.list(req.user, byLanguage(req, res));
  }

  @Get('direct/recipients')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiQuery({ name: 'q', required: false })
  @ApiOperation({ summary: 'Parents the caller may message, by student (BR-COM-003.8)' })
  recipients(@Req() req: AuthenticatedRequest, @Query('q') q?: string) {
    return this.direct.recipients(req.user, q);
  }

  @Post('direct')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'Start or reopen a conversation with a parent (FR-COM-003.12)' })
  startDirect(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response, @Body() input: StartDirectInput) {
    return this.direct.start(req.user, input, byLanguage(req, res));
  }

  // COM-004-S01. Declared before `direct/:id` so "teachers" isn't read as an id.
  @Get('direct/teachers')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiQuery({ name: 'studentId', required: true })
  @ApiOperation({ summary: "Teachers a parent may write to about a child (FR-COM-004.1, BR-COM-004.1)" })
  directTeachers(@Req() req: AuthenticatedRequest, @Query('studentId') studentId: string) {
    if (!studentId) throw new BadRequestException(apiError('communication.chooseChild'));
    return this.direct.teachers(req.user, studentId);
  }

  @Post('direct/teachers')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: "A parent starts or reopens a conversation with a child's teacher (FR-COM-004.2)" })
  startTeacherDirect(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response, @Body() input: StartTeacherDirectInput) {
    return this.direct.startWithTeacher(req.user, input, byLanguage(req, res));
  }

  // COM-004-S07. Declared before `direct/:id` so "preferences" isn't read as an id.
  @Get('direct/preferences')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: "A teacher's direct-message preferences (FR-COM-004.5, .6)" })
  directPreferences(@Req() req: AuthenticatedRequest) {
    return this.direct.preferences(req.user);
  }

  @Put('direct/preferences')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'Accept parent messages or not, and the horario de atención (FR-COM-004.5, .6)' })
  updateDirectPreferences(@Req() req: AuthenticatedRequest, @Body() input: DirectPreferencesInput) {
    return this.direct.updatePreferences(req.user, input);
  }

  // COM-004-S02. Declared before `direct/:id` so "schools" isn't read as an id.
  @Get('direct/schools')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiQuery({ name: 'studentId', required: true })
  @ApiOperation({ summary: "The school inbox a parent may write to about a child (FR-COM-004.7, BR-COM-004.4)" })
  directSchools(@Req() req: AuthenticatedRequest, @Query('studentId') studentId: string) {
    if (!studentId) throw new BadRequestException(apiError('communication.chooseChild'));
    return this.direct.inboxSchools(req.user, studentId);
  }

  @Post('direct/inbox')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'A parent writes to "Personal de la escuela" (FR-COM-004.7)' })
  startInbox(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response, @Body() input: StartInboxInput) {
    return this.direct.startInbox(req.user, input, byLanguage(req, res));
  }

  // FR-COM-003.20, BR .14 (S04). Declared before `direct/:id` so "reports" isn't read as an id.
  @Get('direct/reports')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: "The organization's reported direct conversations, for admins (FR-COM-003.20)" })
  listDirectReports(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    return this.direct.reports(req.user, byLanguage(req, res));
  }

  @Get('direct/reports/conversations/:id')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'A reported conversation, read-only and logged, for admins (BR-COM-003.14)' })
  reviewDirect(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.direct.review(req.user, id, byLanguage(req, res));
  }

  @Post('direct/reports/:reportId/resolve')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'Resolve a report with a note (FR-COM-003.20)' })
  resolveDirectReport(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('reportId') reportId: string,
    @Body() input: ResolveDirectReportInput,
  ) {
    return this.direct.resolve(req.user, reportId, input, byLanguage(req, res));
  }

  @Post('direct/:id/report')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'Report a direct conversation, as a participant (FR-COM-003.20)' })
  reportDirect(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id') id: string,
    @Body() input: ReportDirectInput,
  ) {
    return this.direct.report(req.user, id, input, byLanguage(req, res));
  }

  @Get('direct/:id')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'A conversation with its messages; marks it read (FR-COM-003.13)' })
  getDirect(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response, @Param('id') id: string) {
    return this.direct.get(req.user, id, byLanguage(req, res));
  }

  @Post('direct/:id/messages')
  @RequirePermissions(Perm.COMMUNICATION_DIRECT)
  @ApiOperation({ summary: 'Send a direct message (FR-COM-003.13)' })
  sendDirect(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: SendDirectMessageInput) {
    return this.direct.send(req.user, id, input);
  }
}

