import { FetchDataQueryDto } from '@/api-contracts';
import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApplyChangeRequestInput, ChangeRequestView, CreateChangeRequestInput, MyChangeRequestsView, RejectChangeRequestInput } from './change-request.inputs';
import { ChangeRequestsService } from './change-requests.service';

/**
 * A guardian's change requests for their child (PPL-002 FR .13). Guardians hold `VIEW_GRADES` but not always
 * `VIEW_STUDENTS`, so the routes accept either; the service lets only a guardian linked to the student through.
 */
@ApiTags('students')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
@Controller('v1/students/:id/change-requests')
export class StudentChangeRequestsController {
  constructor(private readonly requests: ChangeRequestsService) {}

  @Post()
  @ApiOperation({ summary: "Ask the school to change a section of the guardian's child (replaces the guardian's open request for it)" })
  @ApiOkResponse({ type: ChangeRequestView })
  create(@Param('id') id: string, @Body() body: CreateChangeRequestInput) {
    return this.requests.create(id, body);
  }

  @Get()
  @ApiOperation({ summary: "The caller's change requests for the child, newest first (replaced ones are their history)" })
  @ApiOkResponse({ type: MyChangeRequestsView })
  mine(@Param('id') id: string) {
    return this.requests.mine(id);
  }
}

/**
 * The review queue (PPL-002 FR .13): admins, and staff with `MANAGE_STUDENTS` or `VIEW_STUDENT_HEALTH`, each limited to the
 * sections they could save directly. The service decides per section.
 */
@ApiTags('students')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_STUDENTS, Perm.VIEW_STUDENT_HEALTH)
@Controller('v1/change-requests')
export class ChangeRequestsController {
  constructor(private readonly requests: ChangeRequestsService) {}

  @Get()
  @ApiQuery({ name: 'status', required: false, enum: ['open', 'applied', 'rejected'] })
  @ApiOperation({ summary: "Change requests of the caller's organization they may review (default: open), oldest first" })
  list(@Query() query: FetchDataQueryDto, @Query('status') status?: string) {
    return this.requests.list(query, status || 'open');
  }

  @Post(':id/apply')
  @ApiOperation({ summary: 'Apply a request through the direct save; 409 with the current and proposed values when a field changed since it was sent, unless confirm is true' })
  @ApiOkResponse({ type: ChangeRequestView })
  apply(@Param('id') id: string, @Body() body: ApplyChangeRequestInput) {
    return this.requests.apply(id, body);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject a request with a reason shown to the guardian' })
  @ApiOkResponse({ type: ChangeRequestView })
  reject(@Param('id') id: string, @Body() body: RejectChangeRequestInput) {
    return this.requests.reject(id, body?.reason);
  }
}
