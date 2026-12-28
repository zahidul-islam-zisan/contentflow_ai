import { Global, Module } from '@nestjs/common';
import { MetaMessagingService } from './meta/meta-messaging.service.js';
import { SocialPublisherService } from './publishers/social-publisher.service.js';
import { WebsitePublisherService } from './publishers/website-publisher.service.js';

@Global()
@Module({
  providers: [
    WebsitePublisherService,
    SocialPublisherService,
    MetaMessagingService,
  ],
  exports: [
    WebsitePublisherService,
    SocialPublisherService,
    MetaMessagingService,
  ],
})
export class IntegrationsModule {}
