import { FetchDataQueryDto } from '@/api-contracts';
import { AuthenticatedRequest, AuthUserContext, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { apiError } from '@/auth/errors';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { canSeeStudent, GradeAccessService } from '../grades/grade-access.service';
import { GradesService } from '../grades/grades.service';
import { CreateStudentInput } from './dto/create-student.input';
import { EmergencyContactInput } from './dto/emergency-contact.input';
import { EmergencyContact } from './entities/emergency-contact.entity';
import { UpdateStudentInput } from './dto/update-student.input';
import { Student } from './entities/student.entity';
import { StudentSummary } from './entities/student-summary.entity';
import { StudentSummaryService } from './student-summary.service';
import { isStudentStaff, STUDENT_DENIED, StudentsService } from './students.service';

/** Lists of students are for staff of the organization (see `isStudentStaff`). */
function assertStaff(user: AuthUserContext | undefined): void {
  if (!isStudentStaff(user)) throw new ForbiddenException(STUDENT_DENIED);
}

/** A guardian as the profile lists them: the account link becomes `hasAccount`. */
function enrichGuardian<T extends { firstName: string; fatherName: string; userId: string | null }>({ userId, ...p }: T) {
  return { ...p, name: `${p.firstName} ${p.fatherName}`, hasAccount: !!userId };
}

function enrichStudent(s: Student) {
  // The storage key stays server-side; lists and profiles learn only that a photo exists.
  const { photoKey, ...rest } = s;
  return {
    ...rest,
    hasPhoto: !!photoKey,
    initials: `${s.firstName.charAt(0)}${s.fatherName.charAt(0)}`,
    name: `${s.firstName} ${s.fatherName}`,
    fullName: [s.firstName, s.middleName, s.fatherName, s.motherName].filter(Boolean).join(' '),
    email: s.user?.email,
    color: s.user?.color,
  };
}

@ApiTags('students')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_STUDENTS)
@Controller('v1/students')
export class StudentsController {
  constructor(
    private readonly studentsService: StudentsService,
    private readonly gradesService: GradesService,
    private readonly gradeAccess: GradeAccessService,
    private readonly summaryService: StudentSummaryService,
  ) {}

  @Get('count')
  @ApiOperation({ summary: 'Students count' })
  async findManyStudentsCount(@Req() req: AuthenticatedRequest, @Query() query: FetchDataQueryDto) {
    assertStaff(req.user);
    return this.studentsService.getCount(query);
  }

  @Get('by-school/:schoolId')
  @ApiOperation({ summary: 'Students by school' })
  async findManyBySchoolId(@Req() req: AuthenticatedRequest, @Param('schoolId') schoolId: string) {
    assertStaff(req.user);
    const list = await this.studentsService.findManyBySchoolId(schoolId);
    return list.map((s) => enrichStudent(s as Student));
  }

  @Get('by-course/:courseId')
  @ApiOperation({ summary: 'Students by course' })
  async findManyByCourseId(@Req() req: AuthenticatedRequest, @Param('courseId') courseId: string) {
    // Same rule as the course's grades: staff see the roster, others only the students they may see.
    const scope = await this.gradeAccess.readScope(req.user, courseId);
    const list = await this.studentsService.findManyByCourseId(courseId);
    return list.filter((s) => canSeeStudent(scope, s.id)).map((s) => enrichStudent(s as Student));
  }

  @Get('by-group/:groupId')
  @ApiOperation({ summary: 'Students by class group' })
  async findManyByClassGroupId(@Req() req: AuthenticatedRequest, @Param('groupId') groupId: string) {
    assertStaff(req.user);
    const list = await this.studentsService.findManyByClassGroupId(groupId);
    return list.map((s) => enrichStudent(s as Student));
  }

  @Get()
  @ApiOperation({ summary: 'List students' })
  async findAll(@Req() req: AuthenticatedRequest, @Query() query: FetchDataQueryDto) {
    assertStaff(req.user);
    const resp = await this.studentsService.findAll(query);
    return { ...resp, data: resp.data.map((s) => enrichStudent(s as Student)) };
  }

  @Get(':id/grades')
  @RequirePermissions(Perm.VIEW_GRADES)
  @ApiOperation({ summary: "Student's published grades by course (period optional)" })
  async getStudentsGrades(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('periodId') periodId?: string,
  ) {
    // Self, linked parent, homeroom teacher or admin: every course; other teachers: their courses only.
    const scope = await this.gradeAccess.studentCoursesScope(req.user, id);
    const courses = await this.studentsService.getStudentsGrades(id, periodId);
    if (scope === 'all') return courses;
    const visible = courses.filter((course) => scope.has(course.id));
    if (!visible.length) throw new ForbiddenException(apiError('family.gradesDenied'));
    return visible;
  }

  @Get(':id/average-score')
  @ApiOperation({ summary: 'Average score for student in course/period' })
  @RequirePermissions(Perm.VIEW_GRADES)
  async getAverageScoreForStudent(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('courseId') courseId: string,
    @Query('periodId') periodId: string,
  ) {
    if (!courseId) throw new BadRequestException('courseId is required');
    await this.gradeAccess.assertCanReadStudent(req.user, courseId, id);
    return this.gradesService.getAverageScoreForStudent(courseId, periodId, id);
  }

  @Get(':id/enrollment-code')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Get student enrollment code for parent self-linking' })
  getEnrollmentCode(@Param('id') id: string) {
    return this.studentsService.getEnrollmentCode(id);
  }

  @Post(':id/enrollment-code/regenerate')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Regenerate (revoke) student enrollment code' })
  regenerateEnrollmentCode(@Param('id') id: string) {
    return this.studentsService.regenerateEnrollmentCode(id);
  }

  @Get(':id/connect-token.png')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Printable QR child-connect token (PNG) for welcome letters' })
  async connectTokenQr(@Param('id') id: string, @Res() res: Response) {
    const { png } = await this.studentsService.getConnectTokenQrPng(id);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="connect-${id}.png"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  }

  @Post(':id/attach-user')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Upgrade a profile-only student into an account with magic-link access' })
  attachUser(@Param('id') id: string, @Body() body: { email: string; firstName?: string; lastName?: string }) {
    return this.studentsService.attachUser(id, body);
  }

  @Post()
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Create student' })
  create(@Body() createStudentInput: CreateStudentInput) {
    return this.studentsService.create(createStudentInput).then((s) => enrichStudent(s as Student));
  }

  @Put(':id/emergency-contacts')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: "Replace a student's emergency contacts (1 to 5, in call order) in one transaction; admins and staff only" })
  @ApiBody({ type: [EmergencyContactInput] })
  @ApiOkResponse({ type: [EmergencyContact] })
  replaceEmergencyContacts(@Param('id') id: string, @Body() body: EmergencyContactInput[]) {
    return this.studentsService.replaceEmergencyContacts(id, body);
  }

  @Post(':id/guardians/:parentId')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Link an existing guardian of the organization to the student (Vincular acudiente existente); admins and staff only' })
  async linkGuardian(@Param('id') id: string, @Param('parentId') parentId: string) {
    return (await this.studentsService.linkGuardian(id, parentId)).map(enrichGuardian);
  }

  @Delete(':id/guardians/:parentId')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Unlink a guardian from the student (Desvincular); the guardian and their other children stay. Admins and staff only' })
  async unlinkGuardian(@Param('id') id: string, @Param('parentId') parentId: string) {
    return (await this.studentsService.unlinkGuardian(id, parentId)).map(enrichGuardian);
  }

  @Get(':id/activity')
  @ApiOperation({ summary: "Profile activity log: who read the student's sensitive sections (admins only)" })
  activity(@Param('id') id: string, @Query() query: FetchDataQueryDto) {
    return this.studentsService.activity(id, query);
  }

  @Get('me')
  // Any signed-in student may ask: the lookup is by the caller's own userId (like `GET /teachers/me`).
  @RequirePermissions()
  @ApiOperation({ summary: "The caller's own student id in their organization (404 when they have no student profile)" })
  async findMine(@Req() req: AuthenticatedRequest): Promise<{ id: string }> {
    return this.studentsService.findOwnId(req.user);
  }

  @Get(':id/summary')
  // Same access as the profile: guardians and students hold VIEW_GRADES, not always VIEW_STUDENTS;
  // `resolveAccess` decides who may read which student (PPL-001 BR .2).
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "The profile's four stats: average, attendance, pending work and habits (a teacher's cover only their courses)" })
  async summary(@Req() req: AuthenticatedRequest, @Param('id') id: string): Promise<StudentSummary> {
    const access = await this.studentsService.resolveAccess(id);
    return this.summaryService.summary(id, access, req.user.userId);
  }

  @Get(':id')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: 'Get student by id: only the sections the caller\'s role allows, with a `sections` map, the `tabs` and header `actions` of their row' })
  async findOne(@Param('id') id: string) {
    // The service filters by the caller's row of the matrix (PPL-001 BR .1); this only shapes the result.
    const student = enrichStudent((await this.studentsService.findOne(id)) as unknown as Student);
    return {
      ...student,
      parents: (student.parents ?? []).map(({ userId, ...p }) => ({
        ...p,
        name: `${p.firstName} ${p.fatherName}`,
        // Whether the parent has signed in to Skooltrak (their profile is linked to a user).
        hasAccount: !!userId,
      })),
    };
  }

  @Patch()
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Update student' })
  update(@Body() updateStudentInput: UpdateStudentInput) {
    return this.studentsService
      .update(updateStudentInput.id, updateStudentInput)
      .then((s) => enrichStudent(s as Student));
  }

  @Delete(':id')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: 'Delete student' })
  remove(@Param('id') id: string) {
    return this.studentsService.remove(id);
  }
}
