import { BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PhotoConsentInput, PhotoUploadUrlInput, ProposePhotoInput, SetPhotoInput, StudentPhotoUrlsInput } from './photo-inputs';
import { PhotoProposalsService } from './photo-proposals.service';
import { StudentPhotoConsentService } from './student-photo-consent.service';
import { StudentPhotosService } from './student-photos.service';

/**
 * Official student photos (PPL-001 §6). Writes need `MANAGE_PROFILE_PHOTOS` and staff of the student's
 * organization; reads go to anyone who holds a student-profile row (BR .7), checked in the service.
 * Guardians hold `VIEW_GRADES` but not `VIEW_STUDENTS` (the seeded PARENT role), so the guardian-facing routes accept
 * either; the services (`resolveAccess`, `visiblePhotoStudentIds`, guardian-of-student) decide who sees what.
 */
@ApiTags('students')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_STUDENTS)
@Controller('v1/students')
export class StudentPhotosController {
  constructor(
    private readonly photos: StudentPhotosService,
    private readonly consent: StudentPhotoConsentService,
    private readonly proposals: PhotoProposalsService,
  ) {}

  @Post('photo-urls')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: 'Official photo URLs for many students (lists); only those the caller may see are returned' })
  photoUrls(@Body() body: StudentPhotoUrlsInput) {
    return this.photos.getPhotoUrls(body?.studentIds ?? []);
  }

  @Post(':id/photo/upload-url')
  @RequirePermissions(Perm.MANAGE_PROFILE_PHOTOS)
  @ApiOperation({ summary: "Presigned upload URL for a student's official photo (JPG, PNG or WebP, ≤ 5 MB)" })
  uploadUrl(@Param('id') id: string, @Body() body: PhotoUploadUrlInput) {
    return this.photos.createUploadUrl(id, body?.mimeType, body?.size);
  }

  @Put(':id/photo')
  @RequirePermissions(Perm.MANAGE_PROFILE_PHOTOS)
  @ApiOperation({ summary: "Set a student's official photo from an uploaded key" })
  setPhoto(@Param('id') id: string, @Body() body: SetPhotoInput) {
    return this.photos.setPhoto(id, body?.storageKey);
  }

  @Delete(':id/photo')
  @RequirePermissions(Perm.MANAGE_PROFILE_PHOTOS)
  @ApiOperation({ summary: "Remove a student's official photo" })
  removePhoto(@Param('id') id: string) {
    return this.photos.removePhoto(id);
  }

  @Put(':id/photo-consent')
  @RequirePermissions(Perm.MANAGE_STUDENTS)
  @ApiOperation({ summary: "Record a student's image consent (granted, denied or pending) and the guardian who answered" })
  recordConsent(@Param('id') id: string, @Body() body: PhotoConsentInput) {
    return this.consent.record(id, body);
  }

  @Post(':id/photo-proposals/upload-url')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "Presigned upload URL for a guardian's photo proposal (JPG, PNG or WebP, ≤ 5 MB); guardians of the student only" })
  proposalUploadUrl(@Param('id') id: string, @Body() body: PhotoUploadUrlInput) {
    return this.proposals.createUploadUrl(id, body?.mimeType, body?.size);
  }

  @Post(':id/photo-proposals')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "Propose a photo for the guardian's child from an uploaded key; replaces their pending proposal" })
  propose(@Param('id') id: string, @Body() body: ProposePhotoInput) {
    return this.proposals.propose(id, body?.storageKey);
  }

  @Get(':id/photo-proposals/mine')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "The caller's latest photo proposal for the child (status, reason, preview while pending)" })
  myProposal(@Param('id') id: string) {
    return this.proposals.mine(id);
  }

  @Get(':id/photo')
  @RequirePermissions(Perm.VIEW_STUDENTS, Perm.VIEW_GRADES)
  @ApiOperation({ summary: "Presigned download URL of a student's official photo (empty when none)" })
  getPhoto(@Param('id') id: string) {
    return this.photos.getPhotoUrl(id);
  }
}
