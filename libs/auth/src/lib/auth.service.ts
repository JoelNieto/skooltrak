import { buildAppLink } from '@/shared';
import { notificationContent } from '@/shared/notification-texts';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { hasPermissionBypass } from './auth.guard';
import type { AuthUserContext } from './auth.guard';
import { auth, verifyMagicLinkInternally } from './better-auth';
import { isText } from './is-text';
import { OnboardingStep, assertTransition } from './onboarding-step';
import { createOrgAdminRole } from './organizations/org-admin-role';
import type { Prisma } from '@generated/prisma';
import { RateLimiter } from './rate-limiter';
import { CreateSchoolWithOrgInput } from './dto/create-school-with-org.input';
import { LinkChildInput } from './dto/link-child.input';
import { RequestJoinSchoolInput } from './dto/request-join-school.input';
import { SignUpInput } from './dto/sign-up.input';
import { isLanguage, Language, resolveLanguage } from './language/language';
import { UserLanguage } from './language/language.dto';
import { recipientLanguage } from './language/recipient-language';
import { Perm } from './permissions/permissions.constants';
import { PrismaService } from './prisma.service';
import { apiError, errorText } from './errors/api-error';
import type { ErrorKey } from './errors/catalog';
import { requestLanguage } from './errors/request-language';
import type { LanguageRequest } from './errors/request-language';
import { AuthTokenService } from './auth-token.service';
import { MAGIC_LINK_TTL_MS, SIGNUP_VERIFICATION_TTL_MS, signUpVerificationEmail } from './email/templates';
import { INVITED_ROLE_NAMES, InvitedRole, sendEmail, sendMagicLinkEmail, sendUserInvitation } from './resend.service';

/** Enrollment codes older than this are considered expired and must be regenerated. */
export const ENROLLMENT_CODE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

/** What the screens use of the caller's own teacher and student records. */
const PROFILE_RECORDS = {
  teacher: { select: { id: true } },
  student: { select: { id: true, classGroupId: true } },
} as const;

/** Rate-limit windows for identity-proving endpoints. */
const JOIN_REQUEST_LIMIT = 10;
const JOIN_REQUEST_WINDOW_MS = 15 * 60 * 1000;
const LINK_CHILD_LIMIT = 10;
const LINK_CHILD_WINDOW_MS = 15 * 60 * 1000;

/**
 * Roles allowed to link a child as a parent. Only role-less self-service
 * sign-ups (represented by a null role, handled separately) and existing
 * PARENT accounts may link. Staff (ORG_ADMIN/TEACHER) and STUDENT accounts are
 * blocked so they cannot demote themselves or create spurious parent profiles.
 */
const PARENT_LINKABLE_ROLES = new Set<string>(['PARENT']);

/** The permission that governs inviting each kind of person. Office staff have none: administrators only. */
const INVITE_PERMISSIONS: Partial<Record<InvitedRole, Perm>> = {
  student: Perm.MANAGE_STUDENTS,
  teacher: Perm.MANAGE_TEACHERS,
};

/**
 * Whether the caller may manage the invitation of this account: same organization, and either an
 * administrator or a holder of the permission for that kind of person. The kind is the invited role,
 * or the account's profile when its role isn't one (a teacher with a custom role).
 */
function mayManageInvitation(
  caller: AuthUserContext | undefined,
  account: { organizationId: string | null; role: { name: string } | null; teacher: object | null; student: object | null },
): boolean {
  if (!caller?.organizationId || account.organizationId !== caller.organizationId) return false;
  if (hasPermissionBypass(caller.role)) return true;
  const kind = INVITED_ROLE_NAMES[account.role?.name ?? ''] ?? (account.teacher ? 'teacher' : account.student ? 'student' : null);
  const permission = kind ? INVITE_PERMISSIONS[kind] : undefined;
  return !!permission && !!caller.permissions?.includes(permission);
}

@Injectable()
export class AuthService {
  private readonly rateLimiter = new RateLimiter();

  constructor(
    private prisma: PrismaService,
    private authTokens: AuthTokenService,
  ) {}

  /** Append a row to the onboarding audit log (who/what/when). */
  private async audit(params: {
    action: string;
    actorId?: string | null;
    userId?: string | null;
    organizationId?: string | null;
    detail?: string;
    ip?: string;
  }) {
    await this.prisma.onboardingAuditLog.create({
      data: {
        actorId: params.actorId ?? null,
        userId: params.userId ?? null,
        organizationId: params.organizationId ?? null,
        action: params.action as never,
        detail: params.detail ?? null,
        ip: params.ip ?? null,
      },
    });
  }

  /**
   * Enforce the onboarding state machine and persist a step change.
   * Every write to `User.onboardingStep` must go through here so the
   * transition cannot drift (Phase 2.0).
   */
  private async transitionOnboardingStep(
    userId: string,
    next: OnboardingStep,
    tx?: PrismaService | Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    const current = await db.user.findUnique({
      where: { id: userId },
      select: { onboardingStep: true },
    });
    assertTransition(current?.onboardingStep as OnboardingStep | null | undefined, next);
    await db.user.update({
      where: { id: userId },
      data: { onboardingStep: next },
    });
  }

  /** Persist the result of the last invitation email send for a user. */
  private async setInvitationStatus(
    userId: string,
    status: 'PENDING' | 'SENT' | 'FAILED',
    detail?: string,
  ) {
    await this.prisma.invitationStatus.upsert({
      where: { userId },
      create: { userId, status, detail: detail ?? null },
      update: { status, detail: detail ?? null },
    });
  }

  private getRandomPastelColor() {
    const hue = Math.floor(Math.random() * 360);
    return `hsl(${hue}, 70%, 80%)`;
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  /**
   * Generate JWT token for a user
   */
  generateJwt(user: {
    id: string;
    email: string;
    organizationId: string | null;
    onboardingStep?: string | null;
    role?: { name: string; permissions?: { descriptiveId: string }[] } | null;
  }): string {
    const jwtPayload = {
      userId: user.id,
      email: user.email,
      role: user.role?.name || 'member',
      organizationId: user.organizationId,
      onboardingStep: user.onboardingStep || null,
      permissions: user.role?.permissions?.map((p) => p.descriptiveId) || [],
    };

    const secret = process.env['JWT_SECRET'];
    if (!secret) {
      throw new Error('JWT_SECRET no está configurado');
    }
    return jwt.sign(jwtPayload, secret, { expiresIn: '7d' });
  }

  /** `organizationId` is the caller's active organization, which can differ from `user.organization` (home). */
  async getUser(userId: string, organizationId: string | null = null) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: { include: { permissions: true, organization: true } },
        ...PROFILE_RECORDS,
        organization: true,
      },
    });
    return user && { ...user, ...(await this.userLanguage(user.language, organizationId)) };
  }

  /** LOC-001: saves the caller's own choice; `null` goes back to the organization default. */
  async updateLanguage(userId: string, organizationId: string | null, language: Language | null) {
    await this.prisma.user.update({ where: { id: userId }, data: { language }, select: { id: true } });
    return this.userLanguage(language, organizationId);
  }

  private async userLanguage(own: unknown, organizationId: string | null): Promise<UserLanguage> {
    const organization = organizationId
      ? await this.prisma.organization.findUnique({
          where: { id: organizationId },
          select: { defaultLanguage: true },
        })
      : null;
    return {
      language: isLanguage(own) ? own : null,
      organizationLanguage: organization ? resolveLanguage(null, organization.defaultLanguage) : null,
      effectiveLanguage: resolveLanguage(own, organization?.defaultLanguage),
    };
  }

  async updateThemePreference(userId: string, themePreference: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { themePreference },
      include: {
        role: { include: { permissions: true, organization: true } },
        ...PROFILE_RECORDS,
        organization: true,
      },
    });
  }

  // ==========================================
  // Email Verification (before user creation)
  // ==========================================

  /**
   * Send a verification link to an email address (no user exists yet).
   * Stores a token in the Verification table and sends an email via Resend.
   */
  async sendVerificationLink(email: string, opts?: { language?: Language | null }): Promise<boolean> {
    // Check if a user with this email already exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: { role: true, organization: true },
    });

    if (existingUser) {
      // If user exists but has pending invitation (student/teacher), throw specific error
      if (
        !existingUser.emailVerified &&
        existingUser.role?.name &&
        ['STUDENT', 'TEACHER'].includes(existingUser.role.name)
      ) {
        throw new HttpException(
          apiError('auth.pendingInvitation'),
          HttpStatus.CONFLICT,
        );
      }
      throw new HttpException(apiError('auth.emailRegistered'), HttpStatus.CONFLICT);
    }

    // Generate a random token
    const token = randomUUID();
    const expiresAt = new Date(Date.now() + SIGNUP_VERIFICATION_TTL_MS);

    // Clean up any previous verifications for this email
    await this.prisma.verification.deleteMany({
      where: { identifier: `signup:${email}` },
    });

    // Store in Verification table
    await this.prisma.verification.create({
      data: {
        id: randomUUID(),
        identifier: `signup:${email}`,
        value: token,
        expiresAt,
      },
    });

    // Build verification URL
    const verificationUrl = buildAppLink('/register', { query: { token, email } });

    // Send email via Resend
    await sendEmail({
      to: email,
      // No account yet: only the page that asked says which language.
      ...signUpVerificationEmail({ link: verificationUrl, language: await recipientLanguage(this.prisma, { page: opts?.language }) }),
    });

    return true;
  }

  /**
   * Validate that a verification token is valid and not expired.
   */
  async validateEmailToken(token: string, email: string): Promise<boolean> {
    if (!isText(token) || !isText(email)) {
      throw new BadRequestException(apiError('auth.verificationLinkInvalid'));
    }

    const verification = await this.prisma.verification.findFirst({
      where: {
        identifier: `signup:${email}`,
        value: token,
      },
    });

    if (!verification) {
      throw new BadRequestException(apiError('auth.verificationLinkInvalid'));
    }

    if (verification.expiresAt < new Date()) {
      await this.prisma.verification.delete({ where: { id: verification.id } });
      throw new BadRequestException(apiError('auth.verificationLinkExpired'));
    }

    return true;
  }

  // ==========================================
  // Pending invitation (student/teacher signup)
  // ==========================================

  /** The user behind a pending invitation (created but not yet verified), if the email has one. */
  private async findInvitedUser(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { role: true, organization: true, student: true, teacher: true },
    });

    return user && !user.emailVerified && INVITED_ROLE_NAMES[user.role?.name ?? ''] ? user : null;
  }

  /**
   * Check if an email has a pending invitation. The answer says nothing else about the account.
   */
  async checkPendingInvitation(email: string): Promise<{ hasPendingInvitation: boolean }> {
    return { hasPendingInvitation: !!(await this.findInvitedUser(email)) };
  }

  /**
   * Email a new set-password link for a pending invitation. The link goes only to the email;
   * the answer is the same whether or not there was an invitation to send.
   */
  async createInvitationAccessLink(email: string, opts?: { ip?: string; language?: Language | null }): Promise<{ sent: boolean }> {
    const ip = opts?.ip ?? 'unknown';
    const limit = this.authTokens.hitRateLimit(`invitation:${ip}:${email.toLowerCase().trim()}`);
    if (!limit.allowed) {
      return { sent: false };
    }

    const user = await this.findInvitedUser(email);
    if (!user) {
      return { sent: true };
    }

    const role: InvitedRole = INVITED_ROLE_NAMES[user.role?.name ?? ''] ?? 'student';
    const name =
      role === 'teacher' && user.teacher
        ? `${user.teacher.firstName} ${user.teacher.fatherName}`
        : role === 'student' && user.student
          ? `${user.student.firstName} ${user.student.fatherName}`
          : `${user.firstName} ${user.lastName}`;

    // Invalidate existing tokens so only the new link works
    await this.prisma.verification.deleteMany({
      where: { identifier: user.email },
    });

    try {
      await sendUserInvitation({
        prisma: this.prisma,
        email: user.email,
        name,
        role,
        organizationName: user.organization?.name || 'Skooltrak',
        pageLanguage: opts?.language,
      });
      await this.setInvitationStatus(user.id, 'SENT');
    } catch (error) {
      await this.setInvitationStatus(user.id, 'FAILED', (error as Error).message);
      await this.audit({
        action: 'INVITATION_EMAIL_FAILED',
        userId: user.id,
        organizationId: user.organizationId,
        detail: `create-invitation-access-link: ${(error as Error).message}`,
      });
      throw error;
    }

    return { sent: true };
  }

  /**
   * Resend invitation email for a user with pending setup (student/teacher/office staff). An account the
   * caller may not manage is answered as one that doesn't exist.
   */
  async resendUserInvitation(email: string, caller: AuthUserContext | undefined): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { role: true, organization: true, student: true, teacher: true },
    });

    if (!user || !mayManageInvitation(caller, user)) {
      throw new NotFoundException(apiError('access.userNotFound'));
    }

    if (user.emailVerified) {
      throw new ConflictException(apiError('auth.registrationCompleted'));
    }

    const role = INVITED_ROLE_NAMES[user.role?.name ?? ''];
    if (!role) {
      throw new ForbiddenException(apiError('auth.invitationNotResendable'));
    }
    const name =
      role === 'teacher' && user.teacher
        ? `${user.teacher.firstName} ${user.teacher.fatherName}`
        : role === 'student' && user.student
          ? `${user.student.firstName} ${user.student.fatherName}`
          : `${user.firstName} ${user.lastName}`;

    // Invalidate any existing verification tokens for this email
    await this.prisma.verification.deleteMany({
      where: { identifier: user.email },
    });

    await this.setInvitationStatus(user.id, 'PENDING');

    try {
      await sendUserInvitation({
        prisma: this.prisma,
        email: user.email,
        name,
        role,
        organizationName: user.organization?.name || 'Skooltrak',
      });
      await this.setInvitationStatus(user.id, 'SENT');
      await this.audit({
        action: 'RESEND_INVITATION',
        actorId: caller?.userId,
        userId: user.id,
        organizationId: user.organizationId,
        detail: `email=${user.email}`,
      });
    } catch (error) {
      await this.setInvitationStatus(user.id, 'FAILED', (error as Error).message);
      await this.audit({
        action: 'INVITATION_EMAIL_FAILED',
        actorId: caller?.userId,
        userId: user.id,
        organizationId: user.organizationId,
        detail: `resend: ${(error as Error).message}`,
      });
      throw error;
    }

    return true;
  }

  // ==========================================
  // Sign Up (after email verification)
  // ==========================================

  /**
   * Create a new user after email has been verified via link.
   * Only creates User + Account. No org/role/school.
   */
  async signUp(input: SignUpInput) {
    const { token, email, firstName, lastName, password, language } = input;

    if (!isText(token) || !isText(email)) {
      throw new BadRequestException(apiError('auth.verificationLinkInvalid'));
    }

    // Validate the verification token
    const verification = await this.prisma.verification.findFirst({
      where: {
        identifier: `signup:${email}`,
        value: token,
      },
    });

    if (!verification) {
      throw new BadRequestException(apiError('auth.verificationLinkInvalid'));
    }

    if (verification.expiresAt < new Date()) {
      await this.prisma.verification.delete({ where: { id: verification.id } });
      throw new BadRequestException(apiError('auth.verificationLinkExpired'));
    }

    // Check if email already exists (race condition guard)
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException(apiError('auth.emailRegistered'));
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user and account in a transaction
    const user = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          name: `${firstName} ${lastName}`.trim(),
          firstName,
          lastName,
          password: hashedPassword,
          color: this.getRandomPastelColor(),
          emailVerified: true, // Already verified via link
          onboardingStep: OnboardingStep.CHOOSE_PATH,
          // LOC-001-S05: present when the ES / EN switch was used on the device (BR-LOC-001.2).
          ...(language && { language }),
          // roleId: null (no role yet)
          // organizationId: null (no org yet)
        },
        include: { role: { include: { permissions: true } } },
      });

      // Create Account for better-auth
      await tx.account.create({
        data: {
          id: randomUUID(),
          accountId: user.id,
          providerId: 'credential',
          userId: user.id,
          password: hashedPassword,
        },
      });

      // Delete the used verification token
      await tx.verification.delete({ where: { id: verification.id } });

      return user;
    });

    // Generate JWT
    const accessToken = this.generateJwt(user);
    return { accessToken };
  }

  // ==========================================
  // School + Organization creation (onboarding path 1)
  // ==========================================

  /**
   * Create an organization and school for a user who chose to create a new school.
   */
  async createSchoolWithOrganization(userId: string, input: CreateSchoolWithOrgInput) {
    const { schoolName, schoolShortName } = input;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException(apiError('access.userNotFound'));
    if (user.organizationId) throw new ConflictException(apiError('auth.userAlreadyInOrganization'));

    // Generate unique slug
    const baseSlug = this.generateSlug(schoolName);
    let slug = baseSlug;
    let counter = 1;
    while (await this.prisma.organization.findFirst({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Create Organization
      const organization = await tx.organization.create({
        data: {
          name: schoolName,
          slug,
          description: '',
          active: true,
          onboardingCompleted: false,
        },
      });

      // 2. Create ORG_ADMIN Role for this organization with all permissions
      const role = await createOrgAdminRole(tx, organization.id);

      // 3. Assign role and org to user
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          roleId: role.id,
          organizationId: organization.id,
        },
        include: { role: { include: { permissions: true } } },
      });

      // 4. Create Member (owner)
      await tx.member.create({
        data: {
          id: randomUUID(),
          organizationId: organization.id,
          userId: userId,
          role: 'owner',
        },
      });

      // 5. Create School
      const school = await tx.school.create({
        data: {
          name: schoolName,
          shortName: schoolShortName,
          organizationId: organization.id,
          logo: '',
          address: '',
          city: '',
          state: '',
          zip: '',
          country: '',
          email: '',
          phone: '',
          website: '',
        },
      });

      return { user: updatedUser, organization, school };
    });

    // Persist the onboarding step through the enforced state machine.
    await this.transitionOnboardingStep(userId, OnboardingStep.SCHOOL_SETUP);

    return result;
  }

  // ==========================================
  // Join School (onboarding path 2)
  // ==========================================

  /**
   * Request to join an existing school with a specific role.
   */
  async requestJoinSchool(
    userId: string,
    input: RequestJoinSchoolInput,
    opts?: { ip?: string; request?: LanguageRequest },
  ) {
    const { schoolId, requestedRole, documentId } = input;
    const ip = opts?.ip ?? 'unknown';

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException(apiError('access.userNotFound'));

    // PARENT joins are code-driven: the school/org is derived from the code,
    // so no `schoolId` is required (or trusted) on the request.
    if (requestedRole === 'PARENT') {
      if (!input.enrollmentCode) {
        throw new BadRequestException(apiError('auth.enrollmentCodeNeeded'));
      }
      return this.linkChildByCode(userId, { enrollmentCode: input.enrollmentCode }, { ip, request: opts?.request });
    }

    if (!isText(schoolId)) {
      throw new BadRequestException(apiError('auth.schoolIdRequired'));
    }

    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      include: { organization: true },
    });
    if (!school) throw new NotFoundException(apiError('access.schoolNotFound'));

    const orgId = school.organizationId;

    // Rate-limit identity-proving join attempts per IP
    const limit = this.rateLimiter.hit(`join:${ip}`, JOIN_REQUEST_LIMIT, JOIN_REQUEST_WINDOW_MS);
    if (!limit.allowed) {
      await this.audit({
        action: 'REQUEST_JOIN_SCHOOL',
        actorId: userId,
        userId,
        organizationId: orgId,
        detail: `Rate limited (retry after ${Math.ceil(limit.retryAfterMs / 1000)}s)`,
        ip,
      });
      throw new HttpException(
        apiError('auth.tooManyAttempts'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    switch (requestedRole) {
      case 'STUDENT':
        await this.audit({
          action: 'VERIFY_STUDENT',
          userId,
          organizationId: orgId,
          detail: `schoolId=${schoolId}`,
          ip,
        });
        return this.handleStudentJoin(userId, school, orgId, documentId, opts?.request);

      case 'TEACHER':
      case 'ORG_ADMIN':
        return this.handleAdminTeacherJoin(userId, school, orgId, requestedRole, documentId, opts?.request);

      default:
        throw new BadRequestException(apiError('auth.invalidRole'));
    }
  }

  private async handleStudentJoin(
    userId: string,
    school: { id: string; name: string },
    orgId: string,
    documentId?: string,
    request?: LanguageRequest,
  ) {
    if (!isText(documentId)) {
      throw new BadRequestException(apiError('auth.documentRequired'));
    }

    // Find student record by documentId and schoolId
    const student = await this.prisma.student.findFirst({
      where: { documentId, schoolId: school.id },
    });

    if (!student) {
      throw new NotFoundException(apiError('auth.studentNotPreRegistered'));
    }

    if (student.userId && student.userId !== userId) {
      throw new ConflictException(apiError('auth.studentLinkedToAnotherAccount'));
    }

    // Find or get the STUDENT role
    const studentRole = await this.prisma.role.findFirst({
      where: { name: 'STUDENT', organizationId: null },
    });

    if (!studentRole) {
      throw new Error('Rol de estudiante no encontrado en el sistema');
    }

    // Link the user to the student record and assign role
    await this.prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: student.id },
        data: { userId },
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          roleId: studentRole.id,
          organizationId: orgId,
        },
      });

      // Create Member
      await tx.member.create({
        data: {
          id: randomUUID(),
          organizationId: orgId,
          userId: userId,
          role: 'member',
        },
      });
    });

    await this.transitionOnboardingStep(userId, OnboardingStep.COMPLETED);

    return { status: 'LINKED', message: await this.written('auth.joinAccountLinked', request) };
  }

  // NOTE: The document-based, approval-required parent join path
  // (`handleParentJoin`) was removed. Parents now self-link exclusively via a
  // per-student enrollment code (linkChildByCode), which is the only path the
  // UI exposes. This removes a dead, unreachable branch and unifies the parent
  // contract.

  private async handleAdminTeacherJoin(
    userId: string,
    school: { id: string; name: string },
    orgId: string,
    requestedRole: string,
    documentId?: string,
    request?: LanguageRequest,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.joinRequest.create({
        data: {
          userId,
          schoolId: school.id,
          requestedRole,
          documentId: documentId ?? null,
          status: 'PENDING',
        },
      });

      // Notify all ORG_ADMINs
      await this.notifyOrgAdmins(tx, orgId, userId, school.name, requestedRole);
    });

    await this.transitionOnboardingStep(userId, OnboardingStep.WAITING_APPROVAL);

    return { status: 'PENDING', message: await this.written('auth.joinRequestSent', request) };
  }

  /** A success message in the request's language; Spanish for the flows that don't pass the request. */
  private async written(key: ErrorKey, request?: LanguageRequest): Promise<string> {
    return errorText(key, undefined, request ? await requestLanguage(request, () => this.prisma) : undefined);
  }

  /**
   * Self-onboard/link a parent to a student using a per-student enrollment code.
   * Resolves Student -> School -> Organization, enforces max 2 parents per student,
   * and federates the global User into that Organization via a per-org Parent profile.
   * No admin approval required.
   */
  async linkChildByCode(userId: string, input: LinkChildInput, opts?: { ip?: string; request?: LanguageRequest }) {
    const enrollmentCode = isText(input.enrollmentCode) ? input.enrollmentCode.trim().toUpperCase() : '';
    if (!enrollmentCode) {
      throw new BadRequestException(apiError('auth.enrollmentCodeRequired'));
    }

    const ip = opts?.ip ?? 'unknown';

    // Rate-limit link attempts per IP to blunt brute-force of enrollment codes
    const limit = this.rateLimiter.hit(`link:${ip}`, LINK_CHILD_LIMIT, LINK_CHILD_WINDOW_MS);
    if (!limit.allowed) {
      await this.audit({
        action: 'LINK_CHILD',
        userId,
        detail: `Rate limited (retry after ${Math.ceil(limit.retryAfterMs / 1000)}s)`,
        ip,
      });
      throw new HttpException(
        apiError('auth.tooManyAttempts'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const student = await this.prisma.student.findUnique({
      where: { enrollmentCode },
      omit: { enrollmentCode: false, enrollmentCodeGeneratedAt: false },
      include: {
        school: { include: { organization: true } },
        parents: { select: { id: true, userId: true } },
      },
    });

    if (!student || !student.enrollmentCode) {
      // Do not reveal whether a code exists; log the attempt for auditing.
      await this.audit({ action: 'LINK_CHILD', userId, detail: 'invalid code', ip });
      throw new BadRequestException(apiError('auth.enrollmentCodeInvalid'));
    }

    // Enrollment codes expire; schools must regenerate them for stale students.
    if (
      student.enrollmentCodeGeneratedAt &&
      Date.now() - new Date(student.enrollmentCodeGeneratedAt).getTime() > ENROLLMENT_CODE_MAX_AGE_MS
    ) {
      await this.audit({
        action: 'LINK_CHILD',
        userId,
        organizationId: student.school.organizationId,
        detail: 'expired code',
        ip,
      });
      throw new BadRequestException(apiError('auth.enrollmentCodeExpired'));
    }

    const orgId = student.school.organizationId;

    // Rule: maximum 2 linked parents per student
    if (student.parents.length >= 2) {
      throw new ConflictException(apiError('auth.studentGuardianLimit'));
    }

    return this.linkParentToStudent(userId, student.id, input, { ip, request: opts?.request });
  }

  /**
   * Throws if `roleName` belongs to an account that must not link as a parent
   * (staff/students). A `null`/`undefined` role (fresh self-service sign-up) or
   * an existing PARENT is allowed.
   */
  private assertRoleCanLinkAsParent(roleName: string | null | undefined): void {
    if (roleName && !PARENT_LINKABLE_ROLES.has(roleName)) {
      throw new ForbiddenException(apiError('auth.cannotLinkAsGuardian'));
    }
  }

  /**
   * Fetch the user's current role and reject up-front if they are not allowed
   * to link as a parent. Used before consuming a single-use connect token so a
   * blocked account cannot burn a token meant for a real parent.
   */
  private async assertUserCanLinkAsParent(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: { select: { name: true } } },
    });
    this.assertRoleCanLinkAsParent(user?.role?.name);
  }

  /**
   * Shared parent-linking core used by both the enrollment-code path
   * (`linkChildByCode`) and the QR child-connect token path. Keeping the
   * logic in one place prevents the two flows from diverging.
   */
  private async linkParentToStudent(
    userId: string,
    studentId: string,
    input: LinkChildInput,
    opts?: { ip?: string; request?: LanguageRequest },
  ) {
    const ip = opts?.ip ?? 'unknown';

    const student = await this.prisma.student.findUniqueOrThrow({
      where: { id: studentId },
      include: {
        school: { include: { organization: true } },
        parents: { select: { id: true, userId: true } },
      },
    });

    const orgId = student.school.organizationId;

    if (student.parents.length >= 2) {
      throw new ConflictException(apiError('auth.studentGuardianLimit'));
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        organizationId: true,
        roleId: true,
        role: { select: { name: true } },
      },
    });

    // Only users without a role yet (fresh self-service sign-ups) or existing
    // parents should receive the PARENT role. Never demote an existing
    // ORG_ADMIN / TEACHER / STUDENT just because they redeemed a child-connect
    // link or enrollment code — the account keeps its role and simply gains the
    // Parent link.
    const currentRoleName = user.role?.name;

    // Staff and students must not be able to link themselves as a parent.
    // Their accounts have a dedicated purpose; a parent connection would either
    // demote them or create a spurious Parent profile. Only role-less
    // self-service sign-ups and existing parents may link a child.
    this.assertRoleCanLinkAsParent(currentRoleName);

    const shouldAssignParentRole = !user.roleId || currentRoleName === 'PARENT';

    const existingParent = await this.prisma.parent.findFirst({
      where: { userId, organizationId: orgId },
    });

    const alreadyLinked = !!existingParent && student.parents.some((p) => p.id === existingParent.id);

    if (alreadyLinked) {
      return {
        status: 'LINKED',
        message: await this.written('auth.studentAlreadyLinkedToYou', opts?.request),
        studentId: student.id,
        organizationId: orgId,
        schoolId: student.schoolId,
      };
    }

    const parentRole = await this.prisma.role.findFirst({
      where: { name: 'PARENT', organizationId: null },
      include: { permissions: true },
    });
    if (!parentRole) {
      throw new Error('Rol de padre/tutor no encontrado en el sistema');
    }

    await this.prisma.$transaction(async (tx) => {
      let parentId: string;

      if (existingParent) {
        parentId = existingParent.id;
        const updateData: Record<string, unknown> = {};
        if (input.firstName) updateData['firstName'] = input.firstName;
        if (input.middleName !== undefined) updateData['middleName'] = input.middleName;
        if (input.fatherName) updateData['fatherName'] = input.fatherName;
        if (input.motherName !== undefined) updateData['motherName'] = input.motherName;
        if (input.documentId) updateData['documentId'] = input.documentId;
        if (input.phone) updateData['phone'] = input.phone;
        if (input.email) updateData['email'] = input.email;
        if (input.relationship) updateData['relationship'] = input.relationship;
        if (input.occupation !== undefined) updateData['occupation'] = input.occupation;
        if (input.workPhone !== undefined) updateData['workPhone'] = input.workPhone;
        if (input.address !== undefined) updateData['address'] = input.address;
        if (Object.keys(updateData).length > 0) {
          await tx.parent.update({ where: { id: parentId }, data: updateData });
        }
      } else {
        const created = await tx.parent.create({
          data: {
            firstName: input.firstName || user.firstName,
            middleName: input.middleName || '',
            fatherName: input.fatherName || user.lastName,
            motherName: input.motherName || '',
            documentId: input.documentId || '',
            phone: input.phone || '',
            email: input.email || user.email,
            relationship: input.relationship || 'PARENT',
            occupation: input.occupation || '',
            workPhone: input.workPhone || '',
            address: input.address || '',
            organizationId: orgId,
            userId,
            students: { connect: { id: student.id } },
          },
        });
        parentId = created.id;
      }

      await tx.parent.update({
        where: { id: parentId },
        data: { students: { connect: { id: student.id } } },
      });

      await tx.member.upsert({
        where: { organizationId_userId: { organizationId: orgId, userId } },
        create: {
          id: randomUUID(),
          organizationId: orgId,
          userId,
          role: 'member',
        },
        update: {},
      });

      await tx.user.update({
        where: { id: userId },
        data: {
          ...(shouldAssignParentRole ? { roleId: parentRole.id } : {}),
          ...(user.organizationId ? {} : { organizationId: orgId }),
        },
      });
    });

    await this.transitionOnboardingStep(userId, OnboardingStep.COMPLETED);

    await this.audit({
      action: 'LINK_CHILD',
      userId,
      organizationId: orgId,
      detail: `studentId=${student.id}`,
      ip,
    });

    return {
      status: 'LINKED',
      message: await this.written('auth.studentLinked', opts?.request),
      studentId: student.id,
      organizationId: orgId,
      schoolId: student.schoolId,
    };
  }

  private async notifyOrgAdmins(
    tx: any,
    orgId: string,
    requestingUserId: string,
    schoolName: string,
    requestedRole: string,
  ) {
    const requestingUser = await tx.user.findUnique({
      where: { id: requestingUserId },
      select: { firstName: true, lastName: true, email: true },
    });

    // Find all ORG_ADMINs for this organization
    const adminUsers = await tx.user.findMany({
      where: {
        organizationId: orgId,
        role: { name: 'ORG_ADMIN' },
      },
      select: { id: true },
    });

    const content = notificationContent('JOIN_REQUEST', {
      name: requestingUser ? `${requestingUser.firstName} ${requestingUser.lastName}` : null,
      email: requestingUser?.email ?? null,
      school: schoolName,
      role: requestedRole,
    });

    // Create notifications for each admin
    for (const admin of adminUsers) {
      await tx.notification.create({
        data: {
          recipientId: admin.id,
          ...content,
          relatedId: requestingUserId,
        },
      });
    }
  }

  // ==========================================
  // Approve / Reject Join Requests
  // ==========================================

  async approveJoinRequest(requestId: string, approve: boolean, adminUserId: string) {
    if (!isText(requestId)) throw new NotFoundException(apiError('auth.joinRequestNotFound'));

    const joinRequest = await this.prisma.joinRequest.findUnique({
      where: { id: requestId },
      include: {
        user: true,
        school: { include: { organization: true } },
      },
    });

    if (!joinRequest) throw new NotFoundException(apiError('auth.joinRequestNotFound'));
    if (joinRequest.status !== 'PENDING') throw new ConflictException(apiError('auth.joinRequestHandled'));

    // Verify the admin belongs to this organization
    const adminUser = await this.prisma.user.findUnique({
      where: { id: adminUserId },
      include: { role: true },
    });

    if (!adminUser || adminUser.organizationId !== joinRequest.school.organizationId) {
      throw new ForbiddenException(apiError('auth.joinRequestDenied'));
    }

    const orgId = joinRequest.school.organizationId;

    if (!approve) {
      // Reject
      await this.prisma.$transaction(async (tx) => {
        await tx.joinRequest.update({
          where: { id: requestId },
          data: { status: 'REJECTED' },
        });

        await tx.notification.create({
          data: {
            recipientId: joinRequest.userId,
            ...notificationContent('REQUEST_REJECTED', { school: joinRequest.school.name }),
          },
        });
      });

      await this.transitionOnboardingStep(joinRequest.userId, OnboardingStep.CHOOSE_PATH);

      await this.audit({
        action: 'REJECT_JOIN_REQUEST',
        actorId: adminUserId,
        userId: joinRequest.userId,
        organizationId: orgId,
        detail: `requestId=${requestId}`,
      });

      return true;
    }

    // Approve
    await this.prisma.$transaction(async (tx) => {
      await tx.joinRequest.update({
        where: { id: requestId },
        data: { status: 'APPROVED' },
      });

      const { requestedRole } = joinRequest;

      // Find the role (prefer org-specific, fall back to global)
      let role = await tx.role.findFirst({
        where: {
          name: requestedRole,
          OR: [{ organizationId: orgId }, { organizationId: null }],
        },
        include: { permissions: true },
        orderBy: { organizationId: { sort: 'asc', nulls: 'last' } },
      });

      if (!role) {
        // Fallback: create role with appropriate permissions
        const globalRole = await tx.role.findFirst({
          where: { name: requestedRole, organizationId: null },
          include: { permissions: true },
        });
        const permConnections = globalRole?.permissions.map((p) => ({ id: p.id })) ?? [];

        role = await tx.role.create({
          data: {
            name: requestedRole,
            description: `${requestedRole} role`,
            organizationId: requestedRole === 'ORG_ADMIN' ? orgId : null,
            permissions: { connect: permConnections },
          },
          include: { permissions: true },
        });
      }

      // Assign role and org to user
      await tx.user.update({
        where: { id: joinRequest.userId },
        data: {
          roleId: role.id,
          organizationId: orgId,
        },
      });

      // Create Member
      await tx.member.upsert({
        where: {
          organizationId_userId: {
            organizationId: orgId,
            userId: joinRequest.userId,
          },
        },
        create: {
          id: randomUUID(),
          organizationId: orgId,
          userId: joinRequest.userId,
          role: 'member',
        },
        update: {},
      });

      // For PARENT: link the parent record
      if (requestedRole === 'PARENT' && joinRequest.documentId) {
        const parent = await tx.parent.findFirst({
          where: { documentId: joinRequest.documentId, organizationId: orgId },
        });
        if (parent && !parent.userId) {
          await tx.parent.update({
            where: { id: parent.id },
            data: { userId: joinRequest.userId },
          });
        }
      }

      // For TEACHER: create the teacher profile. Self-service onboarding does not
      // collect all required Teacher fields, so we seed best-effort values and
      // let the teacher complete their profile later. userId is @unique on
      // Teacher, so guard against an already-existing record (re-approval, etc.).
      if (requestedRole === 'TEACHER') {
        const existingTeacher = await tx.teacher.findUnique({
          where: { userId: joinRequest.userId },
        });
        if (!existingTeacher) {
          await tx.teacher.create({
            data: {
              firstName: joinRequest.user.firstName,
              middleName: '',
              fatherName: joinRequest.user.lastName,
              motherName: '',
              gender: 'FEMALE',
              organizationId: orgId,
              userId: joinRequest.userId,
              // Personal details live in the teacher's private record (PPL-003 BR .5).
              private: { create: { documentId: joinRequest.documentId ?? '', birthDate: new Date() } },
            },
          });
        }
      }

      // Notify the user
      await tx.notification.create({
        data: {
          recipientId: joinRequest.userId,
          ...notificationContent('REQUEST_APPROVED', { school: joinRequest.school.name }),
        },
      });
    });

    await this.transitionOnboardingStep(joinRequest.userId, OnboardingStep.COMPLETED);

    await this.audit({
      action: 'APPROVE_JOIN_REQUEST',
      actorId: adminUserId,
      userId: joinRequest.userId,
      organizationId: orgId,
      detail: `requestId=${requestId}`,
    });

    return true;
  }

  // ==========================================
  // Queries
  // ==========================================

  /**
   * Get schools that users can join, filtered by a search term.
   * Search-only (no enumeration) to reduce cross-tenant disclosure.
   */
  async getAvailableSchools(query: string) {
    const term = query.trim();
    return this.prisma.school.findMany({
      where: {
        OR: [
          { name: { contains: term, mode: 'insensitive' } },
          { organization: { name: { contains: term, mode: 'insensitive' } } },
        ],
      },
      include: {
        organization: {
          select: { id: true, name: true },
        },
      },
      orderBy: { name: 'asc' },
      take: 50,
    });
  }

  /**
   * Get pending join requests for an organization
   */
  async getPendingJoinRequests(organizationId: string) {
    return this.prisma.joinRequest.findMany({
      where: {
        school: { organizationId },
        status: 'PENDING',
      },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, image: true },
        },
        school: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get the current join request status for a user
   */
  async getMyJoinRequestStatus(userId: string) {
    return this.prisma.joinRequest.findFirst({
      where: { userId },
      include: {
        school: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Check if a user's email is verified
   */
  async isEmailVerified(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { emailVerified: true },
    });
    return user?.emailVerified ?? false;
  }

  /**
   * Get onboarding status for an organization
   */
  async getOnboardingStatus(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        onboardingCompleted: true,
        _count: {
          select: {
            schools: true,
          },
        },
      },
    });

    const school = await this.prisma.school.findFirst({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        _count: {
          select: {
            degrees: true,
            studyPlans: true,
            courses: true,
            classGroups: true,
          },
        },
      },
    });

    return {
      onboardingCompleted: org?.onboardingCompleted ?? false,
      schoolId: school?.id,
      schoolName: school?.name,
      degreesCount: school?._count?.degrees ?? 0,
      studyPlansCount: school?._count?.studyPlans ?? 0,
      coursesCount: school?._count?.courses ?? 0,
      groupsCount: school?._count?.classGroups ?? 0,
    };
  }

  /**
   * Mark onboarding as completed for an organization
   */
  async completeOnboarding(organizationId: string, userId: string) {
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { onboardingCompleted: true },
    });

    await this.transitionOnboardingStep(userId, OnboardingStep.COMPLETED);

    return true;
  }

  /**
   * Get notifications for a user
   */
  async getNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { recipientId: userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /**
   * Mark a notification as read
   */
  async markNotificationRead(notificationId: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id: notificationId, recipientId: userId },
      data: { read: true },
    });
  }

  /**
   * Email/password login — same behavior as GraphQL `login` mutation.
   */
  async loginWithEmail(
    email: string,
    password: string,
    onSetCookie: (setCookieHeader: string) => void,
  ): Promise<{ accessToken: string }> {
    const response = await auth.api.signInEmail({
      body: { email, password },
      asResponse: true,
    });

    if (!response.ok) {
      throw new UnauthorizedException(apiError('auth.invalidCredentials'));
    }

    const data = (await response.json()) as { user: { id: string } };

    const setCookieHeader = response.headers.get('set-cookie');
    if (setCookieHeader) {
      onSetCookie(setCookieHeader);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: data.user.id },
      include: { role: { include: { permissions: true } } },
    });

    if (!user) {
      throw new NotFoundException(apiError('access.userNotFound'));
    }

    const accessToken = this.generateJwt(user);
    return { accessToken };
  }

  /**
   * Password reset with token — same behavior as GraphQL `resetPassword` mutation.
   */
  async resetPasswordWithToken(
    token: string,
    newPassword: string,
    onSetCookie: (setCookieHeader: string) => void,
    language?: Language,
  ): Promise<{ accessToken: string }> {
    if (!isText(token)) {
      throw new UnauthorizedException(apiError('auth.resetTokenInvalid'));
    }

    // A row found by its value counts only as a set-password row, filed under a user's email.
    let verification = await this.prisma.verification.findFirst({
      where: { value: token },
    });
    let user = verification
      ? await this.prisma.user.findUnique({ where: { email: verification.identifier } })
      : null;

    if (!user) {
      verification = await this.prisma.verification.findFirst({
        where: { identifier: `reset-password:${token}` },
      });
    }

    if (!verification) {
      throw new UnauthorizedException(apiError('auth.resetTokenInvalid'));
    }

    if (verification.expiresAt < new Date()) {
      await this.prisma.verification.delete({ where: { id: verification.id } });
      throw new UnauthorizedException(apiError('auth.resetTokenInvalid'));
    }

    // A `reset-password:` row holds the user's id as its value.
    user ??= await this.prisma.user.findUnique({ where: { id: verification.value } });

    if (!user) {
      throw new NotFoundException(apiError('access.userNotFound'));
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const userWithRole = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { role: true },
    });
    const isInvitedTeacher = userWithRole?.role?.name === 'TEACHER' && !!userWithRole.organizationId;

    // LOC-001-S05: only an account being activated takes the device's language, and never over a choice.
    const activating = userWithRole?.emailVerified === false && !userWithRole.language;

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        emailVerified: true,
        ...(activating && language && { language }),
      },
    });

    if (isInvitedTeacher) {
      await this.transitionOnboardingStep(user.id, OnboardingStep.COMPLETED);
    }

    await this.prisma.account.updateMany({
      where: { userId: user.id, providerId: 'credential' },
      data: { password: hashedPassword },
    });

    await this.prisma.verification.delete({ where: { id: verification.id } });

    const response = await auth.api.signInEmail({
      body: { email: user.email, password: newPassword },
      asResponse: true,
    });

    const setCookieHeader = response.headers.get('set-cookie');
    if (setCookieHeader) {
      onSetCookie(setCookieHeader);
    }

    const fullUser = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: { role: { include: { permissions: true } } },
    });

    const accessToken = this.generateJwt(fullUser!);
    return { accessToken };
  }

  // ==========================================
  // Magic-link auth (Phase 2.2)
  // ==========================================

  /**
   * Request a passwordless login link. Always returns success to avoid
   * account enumeration; the email is only sent when the account exists and is
   * eligible.
   */
  async requestMagicLink(email: string, opts?: { ip?: string; language?: Language | null }): Promise<{ sent: boolean }> {
    const ip = opts?.ip ?? 'unknown';
    const normalized = email.toLowerCase().trim();

    const limit = this.authTokens.hitRateLimit(`magic:${ip}:${normalized}`);
    if (!limit.allowed) {
      return { sent: false };
    }

    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (!user || user.banned) {
      return { sent: true };
    }

    const { raw } = await this.authTokens.issue({
      type: 'MAGIC_LINK',
      ttlMs: MAGIC_LINK_TTL_MS,
      userId: user.id,
      metadata: { email: user.email },
    });

    const url = buildAppLink('/auth/magic-link-callback', { query: { token: raw } });

    try {
      await sendMagicLinkEmail({
        to: user.email,
        name: `${user.firstName} ${user.lastName}`,
        magicLinkUrl: url,
        ttlMs: MAGIC_LINK_TTL_MS,
        language: await recipientLanguage(this.prisma, {
          own: user.language ?? null,
          organizationId: user.organizationId,
          page: opts?.language,
        }),
      });
      await this.audit({ action: 'MAGIC_LINK_ISSUED', userId: user.id, detail: `email=${user.email}`, ip });
    } catch (error) {
      await this.audit({
        action: 'MAGIC_LINK_REJECTED',
        userId: user.id,
        detail: `send-failed: ${(error as Error).message}`,
        ip,
      });
    }

    return { sent: true };
  }

  /**
   * Redeem a magic link. Single-use and time-limited; returns a fresh JWT and
   * establishes a better-auth session cookie so passwordless users are not
   * second-class citizens on the session-backed routes (e.g. change-password).
   */
  async verifyMagicLink(
    token: string,
    opts?: { ip?: string; onSetCookie?: (setCookieHeader: string) => void },
  ): Promise<{ accessToken: string }> {
    const ip = opts?.ip ?? 'unknown';

    if (!isText(token)) {
      throw new UnauthorizedException(apiError('auth.magicLinkInvalid'));
    }

    const limit = this.authTokens.hitRateLimit(`magic-redeem:${ip}`);
    if (!limit.allowed) {
      throw new HttpException(
        apiError('auth.tooManyAttempts'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const redeemed = await this.authTokens.redeem({ type: 'MAGIC_LINK', raw: token, ip });
    if (!redeemed || !redeemed.userId) {
      await this.audit({ action: 'MAGIC_LINK_REJECTED', detail: 'invalid/expired/used', ip });
      throw new UnauthorizedException(apiError('auth.magicLinkInvalid'));
    }

    const user = await this.prisma.user.findUnique({
      where: { id: redeemed.userId },
      include: { role: { include: { permissions: true } } },
    });
    if (!user || user.banned) {
      throw new UnauthorizedException(apiError('access.userNotFound'));
    }

    if (opts?.onSetCookie) {
      await this.establishSessionCookie(user, opts.onSetCookie, ip);
    }

    await this.audit({ action: 'MAGIC_LINK_CONSUMED', userId: user.id, ip });
    return { accessToken: this.generateJwt(user) };
  }

  /**
   * Create a better-auth session (row + signed cookie) for a user who has
   * already proven their identity by another means.
   *
   * Delegates to better-auth's own magic-link verify endpoint via a
   * server-side-only, 30-second verification token so the session row, cookie
   * signing, and cookie cache all stay owned by the library. Never throws: a
   * missing cookie degrades to JWT-only access rather than failing the login.
   */
  private async establishSessionCookie(
    user: { id: string; email: string; firstName: string; lastName: string },
    onSetCookie: (setCookieHeader: string) => void,
    ip: string,
  ): Promise<void> {
    const internalToken = randomBytes(32).toString('base64url');
    let verificationId: string | null = null;

    try {
      const verification = await this.prisma.verification.create({
        data: {
          id: randomUUID(),
          identifier: internalToken,
          value: JSON.stringify({
            email: user.email,
            name: `${user.firstName} ${user.lastName}`.trim(),
          }),
          expiresAt: new Date(Date.now() + 30 * 1000),
        },
      });
      verificationId = verification.id;

      const response = await verifyMagicLinkInternally(internalToken);

      const setCookieHeader = response.headers.get('set-cookie');
      if (setCookieHeader) {
        onSetCookie(setCookieHeader);
        // Consumed by better-auth on success.
        verificationId = null;
      }
    } catch (error) {
      await this.audit({
        action: 'MAGIC_LINK_REJECTED',
        userId: user.id,
        detail: `session-cookie-failed: ${(error as Error).message}`,
        ip,
      });
    } finally {
      if (verificationId) {
        await this.prisma.verification
          .delete({ where: { id: verificationId } })
          .catch(() => undefined);
      }
    }
  }

  // ==========================================
  // QR child-connect tokens (Phase 2.3)
  // ==========================================

  /**
   * Issue a signed, single-use connect token for a student. Rotates any
   * previously issued (unconsumed) token for the same student.
   *
   * Authorization is enforced by the caller (`MANAGE_STUDENTS` on the HTTP
   * routes) plus the organization check below. Note that the data model has no
   * user-to-school membership (`Member` is organization-scoped only), so an
   * actor-level *school* scope cannot be enforced here yet.
   */
  async issueChildConnectToken(
    studentId: string,
    organizationId: string,
    createdById: string,
  ): Promise<{ token: string; url: string }> {
    if (!isText(studentId)) throw new NotFoundException(apiError('auth.studentNotFound'));

    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: { school: true },
    });
    if (!student) throw new NotFoundException(apiError('auth.studentNotFound'));
    if (student.organizationId !== organizationId) {
      throw new ForbiddenException(apiError('auth.studentNotInOrganization'));
    }

    await this.authTokens.revokeFor({ type: 'CHILD_CONNECT', studentId });

    const { raw } = await this.authTokens.issue({
      type: 'CHILD_CONNECT',
      ttlMs: 30 * 24 * 60 * 60 * 1000,
      studentId,
      organizationId,
      createdById,
    });

    const url = buildAppLink('/onboarding/connect-child', { query: { token: raw } });

    await this.audit({
      action: 'CHILD_CONNECT_ISSUED',
      userId: createdById,
      organizationId,
      detail: `studentId=${studentId}`,
      ip: 'unknown',
    });

    return { token: raw, url };
  }

  /**
   * Redeem a QR child-connect token and link the authenticated parent to the
   * intended student. Reuses the shared parent-linking core.
   */
  async redeemChildConnectToken(
    token: string,
    userId: string,
    opts?: { ip?: string },
  ): Promise<{ status: string; studentId: string; organizationId: string; schoolId: string }> {
    const ip = opts?.ip ?? 'unknown';

    if (!isText(token)) {
      throw new UnauthorizedException(apiError('auth.qrCodeInvalid'));
    }

    // Reject staff/students before consuming the single-use token, so a blocked
    // account cannot burn a token intended for a real parent.
    await this.assertUserCanLinkAsParent(userId);

    const limit = this.authTokens.hitRateLimit(`child-connect-redeem:${ip}`);
    if (!limit.allowed) {
      throw new HttpException(
        apiError('auth.tooManyAttempts'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const redeemed = await this.authTokens.redeem({ type: 'CHILD_CONNECT', raw: token, ip, actorId: userId });
    if (!redeemed || !redeemed.studentId || !redeemed.organizationId) {
      await this.audit({ action: 'CHILD_CONNECT_REJECTED', userId, detail: 'invalid/expired/used', ip });
      throw new UnauthorizedException(apiError('auth.qrCodeInvalid'));
    }

    const student = await this.prisma.student.findUniqueOrThrow({
      where: { id: redeemed.studentId },
      include: { school: true },
    });
    if (student.organizationId !== redeemed.organizationId) {
      throw new UnauthorizedException(apiError('auth.qrCodeOtherOrganization'));
    }

    await this.audit({
      action: 'CHILD_CONNECT_CONSUMED',
      userId,
      organizationId: redeemed.organizationId,
      detail: `studentId=${student.id}`,
      ip,
    });

    return this.linkParentToStudent(userId, student.id, {} as LinkChildInput, { ip });
  }
}
