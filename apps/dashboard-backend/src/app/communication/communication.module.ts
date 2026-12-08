import { AuthModule } from '@/auth';
import { Module } from '@nestjs/common';
import { AssignmentAccessService } from '../assignments/assignment-access.service';
import { AssignmentMentionsService } from '../assignments/assignment-mentions';
import { CourseCoverStorage } from '../courses/course-cover-storage';
import { PrismaModule } from '../prisma.module';
import { AssignmentChannelsService } from './assignment-channels.service';
import { ChannelsService } from './channels.service';
import { ConfirmationRemindersService } from './confirmation-reminders.service';
import { CommunicationController } from './communication.controller';
import { DirectAvatarsService } from './direct-avatars';
import { DirectService } from './direct.service';
import { InboxController } from './inbox.controller';
import { InboxCategoriesService } from './inbox-categories.service';
import { InboxService } from './inbox.service';

/** COM-003: channels and direct messages, the only two ways to communicate. COM-004: the school inbox. */
@Module({
  controllers: [CommunicationController, InboxController],
  // COM-006: the pictures resolver signs photos with the auth module; student visibility comes from the global ProfilePhotosModule.
  imports: [PrismaModule, AuthModule],
  // COM-003-S05: the hourly confirmation reminders (FR .21).
  // ACA-003-S02: mentions need the assignment visibility rule; both are stateless, so the module carries its own copy
  // (AssignmentsModule imports this one, so it can't import that one back).
  providers: [AssignmentAccessService, AssignmentMentionsService, ChannelsService, DirectService, DirectAvatarsService, CourseCoverStorage, InboxService, InboxCategoriesService, AssignmentChannelsService, ConfirmationRemindersService],
  exports: [ChannelsService, DirectService, AssignmentChannelsService],
})
export class CommunicationModule {}
