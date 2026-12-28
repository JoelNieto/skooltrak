import { FetchDataQueryDto } from '@/api-contracts';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest, RequireRoles, RoleGuard } from '../auth.guard';
import { AvatarService } from './avatar.service';
import { AvatarUploadUrlInput } from './dto/avatar-upload-url.input';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateUserInput } from './dto/update-user.input';
import { UsersService } from './users.service';
import { apiError, errorText } from '../errors/api-error';

/** Fields a user may change on their own record. */
const SELF_EDITABLE_FIELDS = ['firstName', 'lastName', 'image', 'themePreference'] as const;

export const USER_UPDATE_DENIED = errorText('users.updateDenied');

/** BR-LOC-001.6: a language is chosen only by its owner (`PATCH v1/auth/me/language`), so it is ignored here. */
function withoutLanguage<T extends object>(input: T): T {
  const copy: T & { language?: unknown } = { ...input };
  delete copy.language;
  return copy;
}

function enrichUser(user: unknown) {
  if (!user || typeof user !== 'object') return user;
  const { password: _password, ...rest } = user as { firstName: string; lastName: string; password?: string };
  return {
    ...(rest as Record<string, unknown>),
    name: `${rest.firstName} ${rest.lastName}`,
    initials: `${rest.firstName?.[0] ?? ''}${rest.lastName?.[0] ?? ''}`,
  };
}

/** Never return the password hash. */
function withoutPassword<T>(user: T): Omit<T, 'password'> {
  if (!user || typeof user !== 'object') return user as Omit<T, 'password'>;
  const { password: _password, ...rest } = user as T & { password?: string };
  return rest;
}

/**
 * User management is for SYSADMIN only (`@RequireRoles` on each route; RoleGuard is not global).
 * Avatar routes and the self-service profile update are open to any signed-in user within the
 * limits checked in each handler.
 */
@ApiTags('users')
@Controller('v1/users')
@UseGuards(RoleGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly avatarService: AvatarService,
  ) {}

  @Post()
  @RequireRoles('SYSADMIN')
  @ApiOperation({ summary: 'Create user' })
  create(@Body() createUserInput: CreateUserInput) {
    return this.usersService.create(withoutLanguage(createUserInput)).then((u) => enrichUser(u));
  }

  @Get()
  @RequireRoles('SYSADMIN')
  @ApiOperation({ summary: 'List users' })
  async findAll(@Query() query: FetchDataQueryDto) {
    const list = await this.usersService.findAll(query);
    return list.map((u) => enrichUser(u));
  }

  @Get('count')
  @RequireRoles('SYSADMIN')
  @ApiOperation({ summary: 'Users count' })
  count(@Query() query: FetchDataQueryDto) {
    return this.usersService.count(query);
  }

  @Get('avatar-download-url')
  @ApiOperation({ summary: 'Presigned URL for avatar download' })
  async getAvatarDownloadUrl(@Req() req: AuthenticatedRequest, @Query('userId') userId: string) {
    await this.avatarService.assertCanRead(req.user, userId);
    return this.avatarService.createAvatarDownloadUrl(req.user, userId);
  }

  @Get(':id')
  @RequireRoles('SYSADMIN')
  @ApiOperation({ summary: 'Get user by id' })
  async findOne(@Param('id') id: string) {
    const u = await this.usersService.findOne(id);
    return enrichUser(u);
  }

  /** SYSADMIN may change any field; anyone else may only change their own profile fields. */
  @Patch()
  @ApiOperation({ summary: 'Update user' })
  async update(@Req() req: AuthenticatedRequest, @Body() updateUserInput: UpdateUserInput) {
    if (req.user?.role?.toUpperCase() === 'SYSADMIN') {
      await this.avatarService.assertValidImage(updateUserInput.id, updateUserInput.image);
      return this.usersService.update(updateUserInput.id, withoutLanguage(updateUserInput)).then((u) => enrichUser(u));
    }
    if (!req.user?.userId || updateUserInput.id !== req.user.userId) {
      throw new ForbiddenException(apiError('users.updateDenied'));
    }
    await this.avatarService.assertValidImage(req.user.userId, updateUserInput.image);
    const data: UpdateUserInput = { id: req.user.userId };
    for (const field of SELF_EDITABLE_FIELDS) {
      if (updateUserInput[field] !== undefined) {
        (data as unknown as Record<string, unknown>)[field] = updateUserInput[field];
      }
    }
    return this.usersService.update(req.user.userId, data).then((u) => enrichUser(u));
  }

  @Post('avatar-upload-url')
  @ApiOperation({ summary: 'Presigned URL for avatar upload (1:1)' })
  createAvatarUploadUrl(@Req() req: AuthenticatedRequest, @Body() input: AvatarUploadUrlInput) {
    this.avatarService.assertCanWrite(req.user, input.userId);
    return this.avatarService.createAvatarUploadUrl(input.userId, input.mimeType);
  }

  @Post('avatar-urls')
  @ApiOperation({ summary: 'Resolve avatar URLs for multiple users' })
  getAvatarUrls(@Req() req: AuthenticatedRequest, @Body() body: { userIds?: string[] }) {
    return this.avatarService.getAvatarUrls(req.user, body.userIds ?? []);
  }

  @Get(':id/presigned-avatar-url')
  @ApiOperation({ summary: 'Resolve avatar key to presigned URL' })
  async getAvatarUrl(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    await this.avatarService.assertCanRead(req.user, id);
    const urls = await this.avatarService.getAvatarUrls(req.user, [id]);
    return { url: urls[id] ?? (null as string | null) };
  }

  @Patch(':id/avatar')
  @ApiOperation({ summary: 'Update user avatar storage key' })
  updateAvatar(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: { image: string }) {
    this.avatarService.assertCanWrite(req.user, id);
    return this.avatarService.updateAvatar(id, body.image);
  }

  @Delete(':id')
  @RequireRoles('SYSADMIN')
  @ApiOperation({ summary: 'Delete user' })
  remove(@Param('id') id: string) {
    return this.usersService.remove(id).then((u) => withoutPassword(u));
  }
}
