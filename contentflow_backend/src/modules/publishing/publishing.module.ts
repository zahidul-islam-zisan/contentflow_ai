import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PublishingController } from './publishing.controller.js';
import { PublishingSchedulerService } from './publishing-scheduler.service.js';
import { PublishingService } from './publishing.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [PublishingController],
  providers: [PublishingService, PublishingSchedulerService],
  exports: [PublishingService, PublishingSchedulerService],
})
export class PublishingModule {}
