import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ChangeStoreStatusInput } from './dto/change-store-status.input';
import { SetStoreEnabledInput } from './dto/set-store-enabled.input';
import { StoreSchoolStatus, StoreSchoolSummary } from './entities/store-school-summary.entity';
import { StoreManageService } from './store-manage.service';

/** Tiendas: every school of the organization with its store, and the on/off switch (STO-001-S01). */
@ApiTags('store')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_STORE)
@Controller('v1/store/manage')
export class StoreManageController {
  constructor(private readonly manage: StoreManageService) {}

  @Get('schools')
  @ApiOperation({ summary: 'Schools of the organization with their store status' })
  @ApiOkResponse({ type: [StoreSchoolSummary] })
  schools() {
    return this.manage.listSchools();
  }

  @Put('schools/:schoolId/enabled')
  @ApiOperation({ summary: 'Switch a school store on (draft) or off' })
  @ApiOkResponse({ type: StoreSchoolStatus })
  setEnabled(@Param('schoolId') schoolId: string, @Body() input: SetStoreEnabledInput) {
    return this.manage.setEnabled(schoolId, input.enabled);
  }

  @Post('schools/:schoolId/status')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change a school store status (draft to open)' })
  @ApiOkResponse({ type: StoreSchoolStatus })
  changeStatus(@Param('schoolId') schoolId: string, @Body() input: ChangeStoreStatusInput) {
    return this.manage.changeStatus(schoolId, input.status);
  }
}
