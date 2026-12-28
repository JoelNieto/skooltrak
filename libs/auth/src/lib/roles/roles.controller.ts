import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BetterAuthGuard, RequireRoles, RoleGuard } from '../auth.guard';
import { CreateRoleInput } from './dto/create-role.input';
import { UpdateRoleInput } from './dto/update-role.input';
import { RolesService } from './roles.service';

/** Platform admins only: a `Perm.*` key cannot restrict these (see PermissionsGuard's bypass roles). */
@ApiTags('roles')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, RoleGuard)
@RequireRoles('SYSADMIN')
@Controller('v1/roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post()
  @ApiOperation({ summary: 'Create role' })
  create(@Body() createRoleInput: CreateRoleInput) {
    return this.rolesService.create(createRoleInput);
  }

  @Get()
  @ApiOperation({ summary: 'List roles' })
  findAll() {
    return this.rolesService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get role by id' })
  findOne(@Param('id') id: string) {
    return this.rolesService.findOne(id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update role' })
  update(@Body() updateRoleInput: UpdateRoleInput) {
    return this.rolesService.update(updateRoleInput.id, updateRoleInput);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete role' })
  remove(@Param('id') id: string) {
    return this.rolesService.remove(id);
  }
}
