import { Global, Logger, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { DevicesController } from './devices.controller';
import { fcmAccountFromEnv, FcmPushSender } from './fcm-push.sender';
import { FilePushSender, LogPushSender } from './other-push.senders';
import { PushService } from './push.service';
import { PUSH_SENDER, PushSender } from './push.types';

/**
 * - `FCM_SERVICE_ACCOUNT_JSON` set: Firebase Cloud Messaging (this environment's project, BR-MOB-002.7).
 * - `PUSH_SENDER=file` + `PUSH_FILE_PATH`: e2e, pushes are written to a file.
 * - otherwise: pushes are only logged.
 */
export function pushSenderFromEnv(env: NodeJS.ProcessEnv = process.env): PushSender {
  if (env['PUSH_SENDER'] === 'file' && env['PUSH_FILE_PATH']) {
    return new FilePushSender(env['PUSH_FILE_PATH']);
  }
  const account = fcmAccountFromEnv(env['FCM_SERVICE_ACCOUNT_JSON']);
  if (account) return new FcmPushSender(account);
  new Logger('PushModule').warn('FCM_SERVICE_ACCOUNT_JSON is not set: push notifications are only logged');
  return new LogPushSender();
}

/** MOB-002: push notifications. Global so communication, grades and finance can send pushes. */
@Global()
@Module({
  imports: [PrismaModule],
  controllers: [DevicesController],
  providers: [PushService, { provide: PUSH_SENDER, useFactory: () => pushSenderFromEnv() }],
  exports: [PushService],
})
export class PushModule {}
