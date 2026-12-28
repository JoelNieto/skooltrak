import { FetchDataQueryDto } from '@/api-contracts';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BetterAuthGuard, RequireRoles, RoleGuard } from '../auth.guard';
import { CreatePermissionInput } from './dto/create-permission.input';
import { UpdatePermissionInput } from './dto/update-permission.input';
import { PermissionsService } from './permissions.service';

/** Platform admins only: a `Perm.*` key cannot restrict these (see PermissionsGuard's bypass roles). */
@ApiTags('permissions')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, RoleGuard)
@RequireRoles('SYSADMIN')
@Controller('v1/permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Post()
  @ApiOperation({ summary: 'Create permission' })
  create(@Body() createPermissionInput: CreatePermissionInput) {
    return this.permissionsService.create(createPermissionInput);
  }

  @Get()
  @ApiOperation({ summary: 'List permissions' })
  findAll(@Query() query: FetchDataQueryDto) {
    return this.permissionsService.findAll(query);
  }

  @Get('count')
  @ApiOperation({ summary: 'Permissions count' })
  count(@Query() query: FetchDataQueryDto) {
    return this.permissionsService.count(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get permission by id' })
  findOne(@Param('id') id: string) {
    return this.permissionsService.findOne(id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update permission' })
  update(@Body() updatePermissionInput: UpdatePermissionInput) {
    return this.permissionsService.update(updatePermissionInput.id, updatePermissionInput);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete permission' })
  remove(@Param('id') id: string) {
    return this.permissionsService.remove(id);
  }
}
