import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Controller, Get, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  ParentAssignmentDetail,
  ParentCourseDetail,
  ParentCourses,
  ParentSubmissionFile,
  ParentWeekWork,
} from './entities/parent-courses.entity';
import { ParentAccount, ParentChildHome, ParentChildren } from './entities/parent-home.entity';
import { ParentCoursesService } from './parent-courses.service';
import { ParentHomeService } from './parent-home.service';

/** Parent home sections (HOM-001). Only the caller's linked children (BR-HOM-001.9). */
@ApiTags('home')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_GRADES)
@Controller('v1/home/parent')
export class ParentHomeController {
  constructor(
    private readonly parentHome: ParentHomeService,
    private readonly parentCourses: ParentCoursesService,
  ) {}

  @Get('children')
  @ApiOperation({ summary: 'Parent home: linked children with alert counts (FR-HOM-001.18)' })
  children(@Req() req: AuthenticatedRequest): Promise<ParentChildren> {
    return this.parentHome.children(req.user);
  }

  @Get('child/:studentId')
  @ApiOperation({ summary: 'Parent home: alerts and KPIs of one linked child (FR-HOM-001.19, .20)' })
  child(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('studentId') studentId: string,
  ): Promise<ParentChildHome> {
    // The alerts depend on the header; appended, so CORS's `Vary: Origin` stays.
    res.vary('Accept-Language');
    return this.parentHome.child(req.user, studentId, req.headers['accept-language']);
  }

  @Get('child/:studentId/account')
  @RequirePermissions(Perm.VIEW_FINANCIALS)
  @ApiOperation({ summary: 'Parent home: account summary of one linked child (FR-HOM-001.22)' })
  account(@Req() req: AuthenticatedRequest, @Param('studentId') studentId: string): Promise<ParentAccount> {
    return this.parentHome.account(req.user, studentId);
  }

  @Get('child/:studentId/courses')
  @ApiOperation({ summary: "Guardian's Cursos: one linked child's courses for a period (FR-MOB-003.9)" })
  @ApiQuery({ name: 'periodId', required: false, description: 'A period of the child\'s school year; default the current one' })
  courses(
    @Req() req: AuthenticatedRequest,
    @Param('studentId') studentId: string,
    @Query('periodId') periodId?: string,
  ): Promise<ParentCourses> {
    return this.parentCourses.courses(req.user, studentId, periodId || undefined);
  }

  @Get('child/:studentId/courses/:courseId')
  @ApiOperation({ summary: "Guardian's Cursos: one course of a linked child, for a period (FR-MOB-003.13)" })
  @ApiQuery({ name: 'periodId', required: false, description: 'A period of the child\'s school year; default the current one' })
  course(
    @Req() req: AuthenticatedRequest,
    @Param('studentId') studentId: string,
    @Param('courseId') courseId: string,
    @Query('periodId') periodId?: string,
  ): Promise<ParentCourseDetail> {
    return this.parentCourses.course(req.user, studentId, courseId, periodId || undefined);
  }

  @Get('child/:studentId/work')
  @ApiOperation({ summary: "Guardian's Tareas: one week of a linked child's assignments (FR-MOB-003.16)" })
  @ApiQuery({ name: 'week', required: false, description: 'A day of the week (YYYY-MM-DD), within the school year; default the current week' })
  week(
    @Req() req: AuthenticatedRequest,
    @Param('studentId') studentId: string,
    @Query('week') week?: string,
  ): Promise<ParentWeekWork> {
    return this.parentCourses.week(req.user, studentId, week || undefined);
  }

  @Get('child/:studentId/assignments/:assignmentId')
  @ApiOperation({ summary: "Guardian's assignment page: one assignment of a linked child (FR-MOB-003.15)" })
  assignment(
    @Req() req: AuthenticatedRequest,
    @Param('studentId') studentId: string,
    @Param('assignmentId') assignmentId: string,
  ): Promise<ParentAssignmentDetail> {
    return this.parentCourses.assignment(req.user, studentId, assignmentId);
  }

  @Get('child/:studentId/assignments/:assignmentId/submission-file')
  @ApiOperation({ summary: "A short-lived link to a linked child's own submitted file (BR-MOB-003.11)" })
  submissionFile(
    @Req() req: AuthenticatedRequest,
    @Param('studentId') studentId: string,
    @Param('assignmentId') assignmentId: string,
  ): Promise<ParentSubmissionFile> {
    return this.parentCourses.submissionFile(req.user, studentId, assignmentId);
  }
}
