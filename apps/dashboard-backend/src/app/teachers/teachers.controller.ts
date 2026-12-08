import { FetchDataQueryDto } from '@/api-contracts';
import { AuthenticatedRequest, AuthUserContext, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { requireOrganization } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CreateTeacherInput } from './dto/create-teacher.input';
import { UpdateOwnTeacherInput } from './dto/update-own-teacher.input';
import { UpdateTeacherInput } from './dto/update-teacher.input';
import { UpdateTeacherPrivateInput } from './dto/update-teacher-private.input';
import { UpdateTeacherEducationInput } from './dto/update-teacher-education.input';
import { TeacherSummary } from './entities/teacher-summary.entity';
import { TeacherSummaryService } from './teacher-summary.service';
import { TEACHER_ORG_DENIED, TeachersService } from './teachers.service';

function enrichTeacher(t: {
  firstName: string;
  middleName: string | null;
  fatherName: string;
  motherName: string | null;
  user?: { color?: string | null } | Record<string, unknown> | null;
  photoKey?: string | null;
}) {
  // The storage key stays server-side; clients learn only that a photo exists.
  const { photoKey, ...rest } = t;
  const color =
    t.user && typeof t.user === 'object' && 'color' in t.user
      ? ((t.user as { color?: string | null }).color ?? null)
      : null;
  return {
    ...rest,
    hasPhoto: !!photoKey,
    name: `${t.firstName} ${t.fatherName}`,
    // The middle and mother names are optional: no gaps when they are missing.
    fullName: [t.firstName, t.middleName, t.fatherName, t.motherName].filter(Boolean).join(' '),
    color,
    initials: `${t.firstName.charAt(0).toUpperCase()}${t.fatherName.charAt(0).toUpperCase()}`,
  };
}

@ApiTags('teachers')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_TEACHERS)
@Controller('v1/teachers')
export class TeachersController {
  constructor(
    private readonly teachersService: TeachersService,
    private readonly prisma: PrismaService,
    private readonly summaryService: TeacherSummaryService,
  ) {}

  @Post()
  @RequirePermissions(Perm.MANAGE_TEACHERS)
  @ApiOperation({ summary: 'Create teacher' })
  async create(@Req() req: AuthenticatedRequest, @Body() createTeacherInput: CreateTeacherInput) {
    // The teacher joins the caller's organization, whatever the request says.
    const x = await this.teachersService.create({ ...createTeacherInput, organizationId: requireOrganization(req.user) });
    return enrichTeacher(x);
  }

  @Get()
  @ApiOperation({ summary: 'List teachers' })
  async findAll(@Query() query: FetchDataQueryDto) {
    const resp = await this.teachersService.findAll(query);
    return { ...resp, data: resp.data.map((t) => enrichTeacher(t)) };
  }

  @Get('count')
  @ApiOperation({ summary: 'Teachers count' })
  findManyTeachersCount(@Query() query: FetchDataQueryDto) {
    return this.teachersService.findCount(query);
  }

  @Get('by-organization/:organizationId')
  @ApiOperation({ summary: 'Teachers by organization' })
  async findManyByOrganizationId(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string) {
    if (requireOrganization(req.user) !== organizationId) throw new ForbiddenException(TEACHER_DENIED);
    const list = await this.teachersService.findManyByOrganizationId(organizationId);
    return list.map((t) => enrichTeacher(t));
  }

  @Get('roles')
  @RequirePermissions(Perm.MANAGE_TEACHERS)
  @ApiOperation({
    summary:
      "Roles a teacher may be given (BR-PPL-003.4): the seeded TEACHER role and the organization's custom roles, each with the permissions it adds over TEACHER",
  })
  findRoleOptions(@Req() req: AuthenticatedRequest) {
    return this.teachersService.findRoleOptions(requireOrganization(req.user));
  }

  @Get('me')
  // Any signed-in user may ask: the lookup is by the caller's own userId, so no permission is needed
  // (an empty list on the handler overrides the class-level VIEW_TEACHERS).
  @RequirePermissions()
  @ApiOperation({
    summary:
      "The caller's own teacher profile, as the `self` row of GET /teachers/:id returns it (`id` first, so callers that only need the id keep working); 404 when they have no teacher profile. `?as=family` returns the family view of this teacher (no private data, work email, employee code or roster; no courses, `coursesSample: true`), never logged as a sensitive read",
  })
  @ApiQuery({ name: 'as', required: false, enum: ['family'] })
  async findMine(@Req() req: AuthenticatedRequest, @Query('as') as?: string) {
    if (as !== undefined && as !== 'family') throw new BadRequestException("El parámetro `as` solo admite 'family'.");
    return enrichTeacher(await this.teachersService.findOwn(req.user, as === 'family' ? 'family' : undefined));
  }

  @Get('me/summary')
  // Like `GET me`: the lookup is by the caller's own userId, so no permission is needed.
  @RequirePermissions()
  @ApiOperation({ summary: "The caller's own load stats, as GET /teachers/:id/summary returns them; 404 without a teacher profile" })
  async mySummary(@Req() req: AuthenticatedRequest): Promise<TeacherSummary> {
    const { teacherId, organizationId } = await this.teachersService.summaryTargetOwn(req.user);
    return this.summaryService.summary(teacherId, organizationId);
  }

  @Patch('me')
  // The teacher edits themself with no permission: the lookup is by the caller's own userId.
  @RequirePermissions()
  @ApiOperation({
    summary:
      "Update the caller's own public profile: only title, bio, teacherSince, officeHours and acceptsParentMessages (BR-PPL-003.2). Any other field gets 403 'Este dato lo cambia Administración.', even unchanged; 404 without a teacher profile. Returns the updated own profile",
  })
  async updateMine(@Req() req: AuthenticatedRequest, @Body() input: UpdateOwnTeacherInput) {
    return enrichTeacher(await this.teachersService.updateOwn(req.user, input as Record<string, unknown>));
  }

  @Get(':id')
  @ApiOperation({ summary: "Get teacher by id: only the sections the caller's role allows, with a `sections` map" })
  async findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    // The service filters by the caller's row of the matrix (PPL-001 BR .1); this only shapes the result.
    return enrichTeacher(await this.teachersService.findProfile(req.user, id));
  }

  @Get(':id/summary')
  @ApiOperation({
    summary:
      "The profile's four load stats: weekly class hours, active courses, distinct students and submissions to grade (a stat that can't be computed is null). Admins, MANAGE_TEACHERS holders and the teacher themself; colleagues and family get 403",
  })
  async summary(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<TeacherSummary> {
    const { teacherId, organizationId } = await this.teachersService.summaryTarget(req.user, id);
    return this.summaryService.summary(teacherId, organizationId);
  }

  @Get(':id/private')
  @ApiOperation({
    summary: "A teacher's private details (cédula, birth date, contact, birthday switch): admins, the teacher and VIEW_STAFF_PRIVATE holders; logged",
  })
  findPrivate(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.teachersService.findPrivate(req.user, id);
  }

  @Put(':id/private')
  @ApiOperation({
    summary:
      "Update a teacher's private details: admins and MANAGE_TEACHERS any field except shareBirthday; the teacher only phone, personal email, address and shareBirthday (403 otherwise); shareBirthday is the teacher's alone (403 Solo la docente puede cambiar esta opción.)",
  })
  updatePrivate(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: UpdateTeacherPrivateInput) {
    return this.teachersService.updatePrivate(req.user, id, input);
  }

  @Put(':id/education')
  // The teacher edits their own list with VIEW_TEACHERS alone; the service decides from the caller's row.
  @RequirePermissions(Perm.MANAGE_TEACHERS, Perm.VIEW_TEACHERS)
  @ApiOperation({
    summary: "Replace a teacher's education list in one transaction: admins, MANAGE_TEACHERS holders and the teacher themself (403 otherwise); 400 for a row without degree or with a future or non-four-digit year",
  })
  updateEducation(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() input: UpdateTeacherEducationInput) {
    return this.teachersService.updateEducation(req.user, id, input);
  }

  @Patch()
  // The teacher edits themself with VIEW_TEACHERS alone; the service decides what each caller may write.
  @RequirePermissions(Perm.MANAGE_TEACHERS, Perm.VIEW_TEACHERS)
  @ApiOperation({
    summary:
      'Update teacher: MANAGE_TEACHERS edits everything the caller can read; the teacher themself edits only their own fields (`sections.edit`)',
  })
  async update(@Req() req: AuthenticatedRequest, @Body() updateTeacherInput: UpdateTeacherInput) {
    await this.assertInOrganization(req.user, updateTeacherInput.id);
    const x = await this.teachersService.update(updateTeacherInput.id, updateTeacherInput, req.user);
    return enrichTeacher(x);
  }

  @Delete(':id')
  @RequirePermissions(Perm.MANAGE_TEACHERS)
  @ApiOperation({ summary: 'Delete teacher' })
  async remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.assertInOrganization(req.user, id);
    return this.teachersService.remove(id);
  }

  /** Throws 403 unless the teacher belongs to the caller's organization (404 when missing). */
  private async assertInOrganization(user: AuthUserContext | undefined, id: string): Promise<void> {
    const organizationId = requireOrganization(user);
    const teacher = await this.prisma.teacher.findUnique({ where: { id }, select: { organizationId: true } });
    if (!teacher) throw new NotFoundException('Docente no encontrado');
    if (teacher.organizationId !== organizationId) throw new ForbiddenException(TEACHER_DENIED);
  }
}

export const TEACHER_DENIED = TEACHER_ORG_DENIED;
