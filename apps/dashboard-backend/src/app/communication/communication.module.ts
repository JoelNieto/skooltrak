import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma.module';
import { AssignmentChannelsService } from './assignment-channels.service';
import { ChannelsService } from './channels.service';
import { ConfirmationRemindersService } from './confirmation-reminders.service';
import { CommunicationController } from './communication.controller';
import { DirectService } from './direct.service';
import { InboxController } from './inbox.controller';
import { InboxCategoriesService } from './inbox-categories.service';
import { InboxService } from './inbox.service';

/** COM-003: channels and direct messages, the only two ways to communicate. COM-004: the school inbox. */
@Module({
  controllers: [CommunicationController, InboxController],
  imports: [PrismaModule],
  // COM-003-S05: the hourly confirmation reminders (FR .21).
  providers: [ChannelsService, DirectService, InboxService, InboxCategoriesService, AssignmentChannelsService, ConfirmationRemindersService],
  exports: [ChannelsService, DirectService, AssignmentChannelsService],
})
export class CommunicationModule {}
