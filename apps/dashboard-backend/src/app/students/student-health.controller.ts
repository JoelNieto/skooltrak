import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthPlanUploadUrlInput, StudentHealthInput } from './dto/student-health.input';
import { HealthPlanUploadUrl, HealthPlanUrl, StudentHealthRecord } from './entities/student-health.entity';
import { StudentHealthService } from './student-health.service';

/**
 * The structured health record (PPL-002 §6). Guardians hold `VIEW_GRADES` but not always `VIEW_STUDENTS`,
 * so the reads accept either; writes need `VIEW_STUDENT_HEALTH` (admins pass every check). The service
 * decides per row (`resolveAccess`): the full record for full health access, the plan link for `full`
 * and `alerts` rows except the student.
 */
@ApiTags('students')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_STUDENTS)
@Controller('v1/students')
export class StudentHealthController {
  constructor(private readonly health: StudentHealthService) {}

  @Get(':id/health')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "A student's full health record: admins, guardians and roles with VIEW_STUDENT_HEALTH (the read is logged for staff)" })
  @ApiOkResponse({ type: StudentHealthRecord })
  get(@Param('id') id: string) {
    return this.health.get(id);
  }

  @Put(':id/health')
  @RequirePermissions(Perm.VIEW_STUDENT_HEALTH)
  @ApiOperation({ summary: "Replace a student's health record and its allergy/condition items in one transaction; admins and roles with VIEW_STUDENT_HEALTH" })
  @ApiOkResponse({ type: StudentHealthRecord })
  replace(@Param('id') id: string, @Body() body: StudentHealthInput) {
    return this.health.replace(id, body);
  }

  @Post(':id/health/plan-upload-url')
  @RequirePermissions(Perm.VIEW_STUDENT_HEALTH)
  @ApiOperation({ summary: "Presigned upload URL for a student's emergency plan (PDF, JPG or PNG, up to 10 MB)" })
  @ApiOkResponse({ type: HealthPlanUploadUrl })
  planUploadUrl(@Param('id') id: string, @Body() body: HealthPlanUploadUrlInput) {
    return this.health.createPlanUploadUrl(id, body?.mimeType, body?.size);
  }

  @Get(':id/health/plan-url')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "Short-lived URL of the student's emergency plan: rows with full or alerts health access, except the student" })
  @ApiOkResponse({ type: HealthPlanUrl })
  planUrl(@Param('id') id: string) {
    return this.health.planUrl(id);
  }
}
