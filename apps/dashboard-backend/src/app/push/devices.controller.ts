import { AuthenticatedRequest, BetterAuthGuard, PermissionsGuard } from '@/auth';
import { Body, Controller, Delete, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RegisterDeviceInput } from './push.input';
import { PushService, RegisteredDevice } from './push.service';

/**
 * MOB-002 FR .2: the caller's phones registered for push. Any signed-in user; always their own
 * devices only (devices belong to a user, not to an organization).
 */
@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(BetterAuthGuard, PermissionsGuard)
@Controller('v1/me/devices')
export class DevicesController {
  constructor(private readonly push: PushService) {}

  @Post()
  @ApiOperation({ summary: 'Register or refresh this phone for push notifications' })
  register(@Req() req: AuthenticatedRequest, @Body() body: RegisterDeviceInput): Promise<RegisteredDevice> {
    return this.push.register(req.user, body);
  }

  @Delete(':token')
  @ApiOperation({ summary: 'Remove this phone (sign-out)' })
  unregister(@Req() req: AuthenticatedRequest, @Param('token') token: string): Promise<{ removed: number }> {
    return this.push.unregister(req.user, token);
  }
}
