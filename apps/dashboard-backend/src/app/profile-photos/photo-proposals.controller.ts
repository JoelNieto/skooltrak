import { FetchDataQueryDto } from '@/api-contracts';
import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { RejectProposalInput } from './photo-inputs';
import { PhotoProposalsService } from './photo-proposals.service';

/**
 * The review queue of guardian photo proposals (PPL-001 FR .11): holders of `MANAGE_PROFILE_PHOTOS`
 * of the proposal's organization (admins implicitly).
 */
@ApiTags('students')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_PROFILE_PHOTOS)
@Controller('v1/photo-proposals')
export class PhotoProposalsController {
  constructor(private readonly proposals: PhotoProposalsService) {}

  @Get()
  @ApiQuery({ name: 'status', required: false, enum: ['PENDING', 'APPROVED', 'REJECTED'] })
  @ApiOperation({ summary: "Photo proposals of the caller's organization (default: pending), oldest first" })
  list(@Query() query: FetchDataQueryDto, @Query('status') status?: string) {
    return this.proposals.list(query, status || 'PENDING');
  }

  @Post(':id/approve')
  @ApiOperation({ summary: "Approve a proposal: it becomes the student's official photo" })
  approve(@Param('id') id: string) {
    return this.proposals.approve(id);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject a proposal, with an optional reason shown to the guardian' })
  reject(@Param('id') id: string, @Body() body: RejectProposalInput) {
    return this.proposals.reject(id, body?.reason);
  }
}
