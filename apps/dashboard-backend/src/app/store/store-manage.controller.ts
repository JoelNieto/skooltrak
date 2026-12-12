import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AddStoreManagerInput } from './dto/add-store-manager.input';
import { ChangeStoreStatusInput } from './dto/change-store-status.input';
import { SetStoreEnabledInput } from './dto/set-store-enabled.input';
import { UpdateStoreSettingsInput } from './dto/update-store-settings.input';
import {
  SlugAvailability,
  StoreBadge,
  StoreManagerPerson,
  StoreSchoolStatus,
  StoreSchoolSummary,
  StoreSettingsView,
  StoreTemplateResult,
} from './entities/store-school-summary.entity';
import { StoreSummary } from './entities/store-summary.entity';
import { StoreManageService } from './store-manage.service';
import { StoreManagersService } from './store-managers.service';
import { StoreSummaryService } from './store-summary.service';

/**
 * Tiendas: the schools with their store, the on/off switch (STO-001-S01), the settings (S02) and the managers (S03).
 * MANAGE_STORE or OPERATE_STORE gets in; the service decides per school (BR-STO-001.8).
 */
@ApiTags('store')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_STORE, Perm.OPERATE_STORE)
@Controller('v1/store/manage')
export class StoreManageController {
  constructor(
    private readonly manage: StoreManageService,
    private readonly managers: StoreManagersService,
    private readonly summaryService: StoreSummaryService,
  ) {}

  @Get('schools')
  @ApiOperation({ summary: 'Schools of the organization with their store status' })
  @ApiOkResponse({ type: [StoreSchoolSummary] })
  schools() {
    return this.manage.listSchools();
  }

  @Get('badge')
  @ApiOperation({ summary: 'Stores the caller manages and their new orders, for the sidebar' })
  @ApiOkResponse({ type: StoreBadge })
  badge() {
    return this.managers.badge();
  }

  @Put('schools/:schoolId/enabled')
  @ApiOperation({ summary: 'Switch a school store on (draft) or off (administration only)' })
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

  @Get('schools/:schoolId/summary')
  @ApiOperation({ summary: 'Resumen of a school store: tiles, oldest open orders, low stock and best sellers' })
  @ApiOkResponse({ type: StoreSummary })
  summary(@Param('schoolId') schoolId: string) {
    return this.summaryService.summary(schoolId);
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

  @Post('schools/:schoolId/template')
  @ApiOperation({ summary: 'Add the uniforms and supplies starter template, hidden and without price (administration only)' })
  @ApiCreatedResponse({ type: StoreTemplateResult })
  applyTemplate(@Param('schoolId') schoolId: string) {
    return this.manage.applyTemplate(schoolId);
  }

  @Get('slug-availability')
  @ApiOperation({ summary: 'Is a store link available for a school?' })
  @ApiQuery({ name: 'slug', required: true })
  @ApiQuery({ name: 'schoolId', required: true })
  @ApiOkResponse({ type: SlugAvailability })
  slugAvailability(@Query('slug') slug: string, @Query('schoolId') schoolId: string) {
    return this.manage.slugAvailability(schoolId, slug ?? '');
  }

  @Get('schools/:schoolId/managers')
  @ApiOperation({ summary: "A school store's managers" })
  @ApiOkResponse({ type: [StoreManagerPerson] })
  managersOf(@Param('schoolId') schoolId: string) {
    return this.managers.list(schoolId);
  }

  @Get('schools/:schoolId/managers/candidates')
  @ApiOperation({ summary: 'Staff and teachers who could manage the store (administration only)' })
  @ApiOkResponse({ type: [StoreManagerPerson] })
  managerCandidates(@Param('schoolId') schoolId: string) {
    return this.managers.candidates(schoolId);
  }

  @Post('schools/:schoolId/managers')
  @ApiOperation({ summary: 'Add a manager to the store (administration only)' })
  @ApiOkResponse({ type: [StoreManagerPerson] })
  addManager(@Param('schoolId') schoolId: string, @Body() input: AddStoreManagerInput) {
    return this.managers.add(schoolId, input.userId);
  }

  @Delete('schools/:schoolId/managers/:userId')
  @ApiOperation({ summary: 'Remove a manager from the store (administration only)' })
  @ApiOkResponse({ type: [StoreManagerPerson] })
  removeManager(@Param('schoolId') schoolId: string, @Param('userId') userId: string) {
    return this.managers.remove(schoolId, userId);
  }
}
