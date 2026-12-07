import { AuthenticatedRequest, BetterAuthGuard, Perm, PermissionsGuard, RequirePermissions } from '@/auth';
import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PhotoUploadUrlInput, SetPhotoInput } from './photo-inputs';
import { TeacherPhotosService } from './teacher-photos.service';

/**
 * Official teacher photos (PPL-001 §6). The teacher themself holds only `VIEW_TEACHERS`, so writes
 * are decided in the service: the teacher or a holder of `MANAGE_PROFILE_PHOTOS` (BR .6).
 */
@ApiTags('teachers')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@RequirePermissions(Perm.VIEW_TEACHERS)
@Controller('v1/teachers')
export class TeacherPhotosController {
  constructor(private readonly photos: TeacherPhotosService) {}

  @Post(':id/photo/upload-url')
  @ApiOperation({ summary: "Presigned upload URL for a teacher's photo (JPG, PNG or WebP, ≤ 5 MB)" })
  uploadUrl(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: PhotoUploadUrlInput) {
    return this.photos.createUploadUrl(req.user, id, body?.mimeType, body?.size);
  }

  @Put(':id/photo')
  @ApiOperation({ summary: "Set a teacher's official photo from an uploaded key" })
  setPhoto(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: SetPhotoInput) {
    return this.photos.setPhoto(req.user, id, body?.storageKey);
  }

  @Delete(':id/photo')
  @ApiOperation({ summary: "Remove a teacher's official photo" })
  removePhoto(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.photos.removePhoto(req.user, id);
  }

  @Get(':id/photo')
  @ApiOperation({ summary: "Presigned download URL of a teacher's photo (official photo, else the account image)" })
  getPhoto(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.photos.getPhotoUrl(req.user, id);
  }
}
