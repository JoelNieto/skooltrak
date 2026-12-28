import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrganizationLanguage, UpdateOrganizationLanguageInput } from './dto/organization-language.dto';
import { OrganizationLanguageService } from './organization-language.service';

@ApiTags('organization-language')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.MANAGE_SCHOOLS)
@Controller('v1/organizations/current/language')
export class OrganizationLanguageController {
  constructor(private readonly organizationLanguage: OrganizationLanguageService) {}

  @Get()
  @ApiOperation({ summary: "My organization's default language and how many people follow it" })
  @ApiOkResponse({ type: OrganizationLanguage })
  find(@Req() req: AuthenticatedRequest): Promise<OrganizationLanguage> {
    return this.organizationLanguage.find(req.user);
  }

  @Patch()
  @ApiOperation({ summary: "Set my organization's default language" })
  @ApiOkResponse({ type: OrganizationLanguage })
  update(
    @Req() req: AuthenticatedRequest,
    @Body() input: UpdateOrganizationLanguageInput,
  ): Promise<OrganizationLanguage> {
    return this.organizationLanguage.update(req.user, input.defaultLanguage);
  }
}
