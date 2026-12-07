import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { HouseholdInput, UpdateHouseholdInput } from './dto/household.input';
import { Household, HouseholdSummary } from './entities/household.entity';
import { HouseholdsService } from './households.service';

/**
 * Households (PPL-002 §6). Admins and staff with MANAGE_STUDENTS read and create; only admins edit (PPL-001 matrix,
 * "Family address and phones"). Everything is scoped to the caller's organization.
 */
@ApiTags('households')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_STUDENTS)
@Controller('v1/households')
export class HouseholdsController {
  constructor(private readonly households: HouseholdsService) {}

  @Get()
  @ApiOperation({ summary: "Search the organization's households by household, guardian or student name (the picker; up to 20)" })
  @ApiQuery({ name: 'search', required: false })
  @ApiOkResponse({ type: [HouseholdSummary] })
  search(@Query('search') search?: string) {
    return this.households.search(search);
  }

  @Post()
  @ApiOperation({ summary: 'Create a household (name and address required)' })
  @ApiOkResponse({ type: Household })
  create(@Body() body: HouseholdInput) {
    return this.households.create(body);
  }

  @Get(':id')
  @ApiOperation({ summary: "A household with the students the caller could open and its guardians; 404 in another organization" })
  @ApiOkResponse({ type: Household })
  findOne(@Param('id') id: string) {
    return this.households.findOne(id);
  }

  @Put(':id')
  @ApiOperation({ summary: "Edit a household's name, address and home phone for every sibling; saving the address clears the review flag. Admins only" })
  @ApiOkResponse({ type: Household })
  update(@Param('id') id: string, @Body() body: UpdateHouseholdInput) {
    return this.households.update(id, body);
  }
}
