import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ChangeStoreStatusInput } from './dto/change-store-status.input';
import { SetStoreEnabledInput } from './dto/set-store-enabled.input';
import { UpdateStoreSettingsInput } from './dto/update-store-settings.input';
import {
  SlugAvailability,
  StoreSchoolStatus,
  StoreSchoolSummary,
  StoreSettingsView,
} from './entities/store-school-summary.entity';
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
  @ApiOperation({ summary: 'Open, pause or resume a school store' })
  @ApiOkResponse({ type: StoreSchoolStatus })
  changeStatus(@Param('schoolId') schoolId: string, @Body() input: ChangeStoreStatusInput) {
    return this.manage.changeStatus(schoolId, input);
  }

  @Get('schools/:schoolId/settings')
  @ApiOperation({ summary: 'Settings of a school store, with what it still needs to open' })
  @ApiOkResponse({ type: StoreSettingsView })
  settings(@Param('schoolId') schoolId: string) {
    return this.manage.getSettings(schoolId);
  }

  @Patch('schools/:schoolId/settings')
  @ApiOperation({ summary: 'Save the name, description, pickup and link of a school store' })
  @ApiOkResponse({ type: StoreSettingsView })
  updateSettings(@Param('schoolId') schoolId: string, @Body() input: UpdateStoreSettingsInput) {
    return this.manage.updateSettings(schoolId, input);
  }

  @Get('slug-availability')
  @ApiOperation({ summary: 'Is a store link available for a school?' })
  @ApiQuery({ name: 'slug', required: true })
  @ApiQuery({ name: 'schoolId', required: true })
  @ApiOkResponse({ type: SlugAvailability })
  slugAvailability(@Query('slug') slug: string, @Query('schoolId') schoolId: string) {
    return this.manage.slugAvailability(schoolId, slug ?? '');
  }
}
