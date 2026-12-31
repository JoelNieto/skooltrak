import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { apiError } from '@/auth/errors';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { INBOX_FILTERS, InboxFilterKey } from '@/shared';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AddInboxHandlerInput, AssignInboxInput, CreateInboxCategoryInput, InviteStaffInput, SendDirectMessageInput, UpdateInboxCategoryInput, UpdateInboxConversationInput } from './dto/communication.input';
import { InboxCategoriesService } from './inbox-categories.service';
import { InboxService } from './inbox.service';

/** COM-004: the school inbox (*Personal de la escuela*), for its handlers and admins. */
@ApiTags('communication')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.COMMUNICATION_INBOX)
@Controller('v1/communication/inbox')
export class InboxController {
  constructor(
    private readonly inbox: InboxService,
    private readonly categories: InboxCategoriesService,
  ) {}

  @Get()
  @ApiQuery({ name: 'schoolId', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'filter', required: false, enum: INBOX_FILTERS })
  @ApiOperation({ summary: 'Inbox conversations of the schools the caller handles (FR-COM-004.9)' })
  list(
    @Req() req: AuthenticatedRequest,
    @Query('schoolId') schoolId?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('filter') filter?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    const key = (INBOX_FILTERS as readonly string[]).includes(filter ?? '') ? (filter as InboxFilterKey) : 'ALL';
    return this.inbox.list(req.user, {
      schoolId: schoolId || undefined,
      q,
      page: Number(page) || 0,
      filter: key,
      categoryId: categoryId || undefined,
    });
  }

  // Declared before `:id` so "handlers" isn't read as an id.
  @Get('categories')
  @ApiQuery({ name: 'schoolId', required: true })
  @ApiOperation({ summary: 'Categories of a school the caller handles (FR-COM-004.9, .12)' })
  categoryOptions(@Req() req: AuthenticatedRequest, @Query('schoolId') schoolId: string) {
    if (!schoolId) throw new BadRequestException(apiError('communication.schoolRequired'));
    return this.inbox.categoryOptions(req.user, schoolId);
  }

  @Get('schools/:schoolId/categories')
  @ApiOperation({ summary: "A school's inbox categories, for admins (FR-COM-004.16)" })
  listCategories(@Req() req: AuthenticatedRequest, @Param('schoolId') schoolId: string) {
    return this.categories.list(req.user, schoolId);
  }

  @Post('schools/:schoolId/categories')
  @ApiOperation({ summary: 'Add an inbox category, for admins (FR-COM-004.16)' })
  createCategory(
    @Req() req: AuthenticatedRequest,
    @Param('schoolId') schoolId: string,
    @Body() input: CreateInboxCategoryInput,
  ) {
    return this.categories.create(req.user, schoolId, input);
  }

  @Patch('schools/:schoolId/categories/:categoryId')
  @ApiOperation({ summary: 'Rename, (de)activate, move or set the default assignee of a category (FR-COM-004.16)' })
  updateCategory(
    @Req() req: AuthenticatedRequest,
    @Param('schoolId') schoolId: string,
    @Param('categoryId') categoryId: string,
    @Body() input: UpdateInboxCategoryInput,
  ) {
    return this.categories.update(req.user, schoolId, categoryId, input);
  }

  @Delete('schools/:schoolId/categories/:categoryId')
  @ApiOperation({ summary: 'Delete an unused category (FR-COM-004.16, BR-COM-004.13)' })
  removeCategory(
    @Req() req: AuthenticatedRequest,
    @Param('schoolId') schoolId: string,
    @Param('categoryId') categoryId: string,
  ) {
    return this.categories.remove(req.user, schoolId, categoryId);
  }

  @Get('handlers')
  @ApiQuery({ name: 'schoolId', required: true })
  @ApiOperation({ summary: 'Handlers of a school the caller handles, to assign to (FR-COM-004.10)' })
  assignees(@Req() req: AuthenticatedRequest, @Query('schoolId') schoolId: string) {
    if (!schoolId) throw new BadRequestException(apiError('communication.schoolRequired'));
    return this.inbox.assignees(req.user, schoolId);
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

  @Post(':id/assign')
  @ApiOperation({ summary: 'Take (no assignee) or assign an inbox conversation (FR-COM-004.10, BR-COM-004.7)' })
  assign(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: AssignInboxInput) {
    return this.inbox.assign(req.user, id, input.assigneeUserId);
  }

  @Post(':id/resolve')
  @ApiOperation({ summary: 'Mark an inbox conversation resolved (FR-COM-004.12, BR-COM-004.9)' })
  resolve(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inbox.resolve(req.user, id);
  }

  @Post(':id/reopen')
  @ApiOperation({ summary: 'Reopen a resolved inbox conversation (FR-COM-004.12)' })
  reopen(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.inbox.reopen(req.user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Move an inbox conversation to another category (FR-COM-004.12)' })
  update(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: UpdateInboxConversationInput) {
    return this.inbox.changeCategory(req.user, id, input.categoryId);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'A handler answers (FR-COM-004.11)' })
  send(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: SendDirectMessageInput) {
    return this.inbox.send(req.user, id, input.body);
  }
}
