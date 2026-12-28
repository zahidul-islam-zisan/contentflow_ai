import { Module } from '@nestjs/common';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AutomationController } from './automation.controller.js';
import { MessagingChannelsController } from './messaging-channels.controller.js';
import { MessagingChannelsService } from './messaging-channels.service.js';
import { MessagingInboxController } from './messaging-inbox.controller.js';
import { MessagingInboxService } from './messaging-inbox.service.js';

@Module({
  imports: [KnowledgeModule, NotificationsModule],
  controllers: [
    MessagingChannelsController,
    MessagingInboxController,
    AutomationController,
  ],
  providers: [MessagingChannelsService, MessagingInboxService],
  exports: [MessagingChannelsService, MessagingInboxService],
})
export class MessagingModule {}
