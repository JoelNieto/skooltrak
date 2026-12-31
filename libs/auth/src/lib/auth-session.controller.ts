import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedRequest } from './auth.guard';
import { AllowAnonymous, BetterAuthGuard, PermissionsGuard, RequirePermissions } from './auth.guard';
import { AuthService } from './auth.service';
import { Perm } from './permissions/permissions.constants';
import { languageFromHeader } from './errors/accept-language';
import { apiError } from './errors/api-error';
import {
  ApproveJoinRequestInput,
  EmailInput,
  IssueChildConnectInput,
  LoginInput,
  ResetPasswordInput,
  ThemePreferenceInput,
  TokenInput,
  ValidateEmailTokenInput,
} from './dto/auth-session.input';
import { CreateSchoolWithOrgInput } from './dto/create-school-with-org.input';
import { RequestJoinSchoolInput } from './dto/request-join-school.input';
import { LinkChildInput } from './dto/link-child.input';
import { SignUpInput } from './dto/sign-up.input';
import { UpdateLanguageInput, UserLanguage } from './language/language.dto';

@ApiTags('auth')
@Controller('v1/auth')
@UseGuards(BetterAuthGuard)
export class AuthSessionController {
  constructor(private readonly authService: AuthService) {}

  /** Best-effort client IP for rate-limiting identity-proving endpoints. */
  private clientIp(req: AuthenticatedRequest): string {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.length > 0) {
      return fwd.split(',')[0].trim();
    }
    if (Array.isArray(fwd) && fwd.length > 0) {
      return fwd[0].trim();
    }
    return req.ip ?? 'unknown';
  }

  /** LOC-001: the language on the signed-out page that asks for an email (BR-LOC-001.4). */
  private pageLanguage(req: AuthenticatedRequest) {
    return languageFromHeader(req.headers['accept-language']);
  }

  @Post('login')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Login (JWT + optional session cookie)' })
  async login(@Body() body: LoginInput, @Res({ passthrough: true }) res: Response) {
    const { accessToken } = await this.authService.loginWithEmail(body.email, body.password, (cookieHeader) => {
      res.setHeader('set-cookie', cookieHeader);
    });
    return { accessToken };
  }

  @Post('reset-password')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Reset password with token' })
  async resetPassword(@Body() body: ResetPasswordInput, @Res({ passthrough: true }) res: Response) {
    const { accessToken } = await this.authService.resetPasswordWithToken(
      body.token,
      body.newPassword,
      (cookieHeader) => {
        res.setHeader('set-cookie', cookieHeader);
      },
      body.language,
    );
    return { accessToken };
  }

  @Post('send-verification-link')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Send signup verification link to email' })
  async sendVerificationLink(@Body() body: EmailInput, @Req() req: AuthenticatedRequest) {
    return this.authService.sendVerificationLink(body.email, { language: this.pageLanguage(req) });
  }

  @Post('validate-email-token')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Validate signup email token' })
  async validateEmailToken(@Body() body: ValidateEmailTokenInput) {
    return this.authService.validateEmailToken(body.token, body.email);
  }

  @Post('check-pending-invitation')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Check pending invitation by email' })
  async checkPendingInvitation(@Body() body: EmailInput) {
    return this.authService.checkPendingInvitation(body.email);
  }

  @Post('create-invitation-access-link')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Email a set-password link for a pending invitation' })
  async createInvitationAccessLink(@Body() body: EmailInput, @Req() req: AuthenticatedRequest) {
    return this.authService.createInvitationAccessLink(body.email, {
      ip: this.clientIp(req),
      language: this.pageLanguage(req),
    });
  }

  @Post('sign-up')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Sign up with verified email token' })
  async signUp(@Body() body: SignUpInput) {
    return this.authService.signUp(body);
  }

  @Get('pending-join-requests')
  @ApiBearerAuth()
  @RequirePermissions(Perm.MANAGE_SCHOOLS)
  @ApiOperation({ summary: 'Pending join requests for current organization' })
  async pendingJoinRequests(@Req() req: AuthenticatedRequest) {
    const organizationId = req.user?.organizationId ?? null;
    if (!organizationId) return [];
    const requests = await this.authService.getPendingJoinRequests(organizationId);
    return requests.map((r) => ({
      id: r.id,
      requestedRole: r.requestedRole,
      documentId: r.documentId || '',
      status: r.status,
      userId: r.user.id,
      userFirstName: r.user.firstName,
      userLastName: r.user.lastName,
      userEmail: r.user.email,
      userImage: r.user.image || '',
      schoolId: r.school.id,
      schoolName: r.school.name,
      createdAt: r.createdAt,
    }));
  }

  @Post('approve-join-request')
  @ApiBearerAuth()
  @RequirePermissions(Perm.MANAGE_SCHOOLS)
  @ApiOperation({ summary: 'Approve or reject a join request' })
  async approveJoinRequest(@Req() req: AuthenticatedRequest, @Body() body: ApproveJoinRequestInput) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.approveJoinRequest(body.requestId, body.approve, userId);
  }

  @Get('onboarding-status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Onboarding progress (GraphQL onboardingStatus equivalent)' })
  async onboardingStatus(@Req() req: AuthenticatedRequest) {
    const organizationId = req.user?.organizationId ?? null;

    if (!organizationId) {
      return {
        onboardingCompleted: false,
        degreesCount: 0,
        studyPlansCount: 0,
        coursesCount: 0,
        groupsCount: 0,
      };
    }

    return this.authService.getOnboardingStatus(organizationId);
  }

  @Get('is-email-verified')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Whether current user email is verified' })
  async isEmailVerified(@Req() req: AuthenticatedRequest) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.isEmailVerified(userId);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user (GraphQL me equivalent)' })
  async me(@Req() req: AuthenticatedRequest) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    const user = await this.authService.getUser(userId, req.user?.organizationId ?? null);
    if (!user) {
      throw new NotFoundException(apiError('access.userNotFound'));
    }
    return user;
  }

  @Patch('me/theme')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update theme preference' })
  async updateTheme(@Req() req: AuthenticatedRequest, @Body() body: ThemePreferenceInput) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    const valid = ['light', 'dark', 'system'].includes(body.themePreference);
    if (!valid) {
      throw new UnauthorizedException(apiError('auth.invalidTheme'));
    }
    return this.authService.updateThemePreference(userId, body.themePreference);
  }

  @Patch('me/language')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Choose my interface language (null follows the organization default)' })
  @ApiOkResponse({ type: UserLanguage })
  async updateLanguage(@Req() req: AuthenticatedRequest, @Body() input: UpdateLanguageInput): Promise<UserLanguage> {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.updateLanguage(userId, req.user?.organizationId ?? null, input.language);
  }

  @Post('create-school-with-organization')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create organization + school for onboarding (returns new JWT)' })
  async createSchoolWithOrganization(@Req() req: AuthenticatedRequest, @Body() input: CreateSchoolWithOrgInput) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    const result = await this.authService.createSchoolWithOrganization(userId, input);
    const accessToken = this.authService.generateJwt(result.user);
    return { accessToken, schoolId: result.school.id };
  }

  @Post('resend-invitation')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resend invitation email for pending user' })
  async resendInvitation(@Req() req: AuthenticatedRequest, @Body() body: EmailInput) {
    return this.authService.resendUserInvitation(body.email, req.user);
  }

  @Get('available-schools')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Schools available to join (search-only; requires a query of at least 3 chars)',
  })
  async availableSchools(@Query('query') query?: string) {
    const q = (query ?? '').trim();
    if (q.length < 3) {
      // Do not enumerate tenants; require a meaningful search term.
      return [];
    }
    const schools = await this.authService.getAvailableSchools(q);
    // Intentionally omit counts/PII to reduce cross-tenant disclosure.
    return schools.map((s) => ({
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      organizationId: s.organizationId,
      logo: s.logo,
      city: s.city,
      country: s.country,
      organizationName: s.organization?.name || '',
    }));
  }

  @Post('request-join-school')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Request to join a school' })
  async requestJoinSchool(@Req() req: AuthenticatedRequest, @Body() input: RequestJoinSchoolInput) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.requestJoinSchool(userId, input, { ip: this.clientIp(req), request: req });
  }

  @Post('link-child')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Link a parent account to a student via enrollment code (auto-link, no approval)' })
  async linkChild(@Req() req: AuthenticatedRequest, @Body() input: LinkChildInput) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.linkChildByCode(userId, input, { ip: this.clientIp(req), request: req });
  }

  @Post('magic-link/request')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Request a passwordless magic-link login email' })
  async requestMagicLink(@Body() body: EmailInput, @Req() req: AuthenticatedRequest) {
    return this.authService.requestMagicLink(body.email, { ip: this.clientIp(req), language: this.pageLanguage(req) });
  }

  @Post('magic-link/verify')
  @AllowAnonymous()
  @ApiOperation({ summary: 'Redeem a magic-link token and receive a JWT' })
  async verifyMagicLink(
    @Body() body: TokenInput,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.verifyMagicLink(body.token, {
      ip: this.clientIp(req),
      onSetCookie: (cookieHeader) => {
        res.setHeader('set-cookie', cookieHeader);
      },
    });
  }

  @Post('child-connect/issue')
  @ApiBearerAuth()
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Issue a single-use QR child-connect token for a student (rotates prior tokens)' })
  async issueChildConnect(@Req() req: AuthenticatedRequest, @Body() body: IssueChildConnectInput) {
    const userId = req.user?.userId;
    const organizationId = req.user?.organizationId;
    if (!userId || !organizationId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.issueChildConnectToken(body.studentId, organizationId, userId);
  }

  @Post('child-connect/redeem')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Redeem a QR child-connect token and link the parent to the student' })
  async redeemChildConnect(@Req() req: AuthenticatedRequest, @Body() body: TokenInput) {
    const userId = req.user?.userId;
    if (!userId) {
      throw new UnauthorizedException(apiError('access.notAuthenticated'));
    }
    return this.authService.redeemChildConnectToken(body.token, userId, { ip: this.clientIp(req) });
  }

  @Get('my-join-request-status')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user join request status' })
  async myJoinRequestStatus(@Req() req: AuthenticatedRequest) {
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!userId) {
      return null;
    }
    const request = await this.authService.getMyJoinRequestStatus(userId);
    if (!request) {
      return null;
    }
    return {
      id: request.id,
      requestedRole: request.requestedRole,
      status: request.status,
      schoolName: request.school?.name || '',
      createdAt: request.createdAt,
    };
  }

  @Post('complete-onboarding')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mark onboarding complete for organization' })
  async completeOnboarding(@Req() req: AuthenticatedRequest) {
    const organizationId = req.user?.organizationId ?? null;
    const sessionUserId = (req.session as { user?: { id?: string } } | undefined)?.user?.id;
    const userId = req.user?.userId ?? sessionUserId;
    if (!organizationId || !userId) {
      throw new UnauthorizedException(apiError('access.organizationNotFound'));
    }
    await this.authService.completeOnboarding(organizationId, userId);
    return true;
  }
}
