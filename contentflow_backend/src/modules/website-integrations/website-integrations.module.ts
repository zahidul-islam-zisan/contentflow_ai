import { Module } from '@nestjs/common';
import { WebsiteIntegrationsController } from './website-integrations.controller.js';
import { WebsiteIntegrationsService } from './website-integrations.service.js';

@Module({
  controllers: [WebsiteIntegrationsController],
  providers: [WebsiteIntegrationsService],
  exports: [WebsiteIntegrationsService],
})
export class WebsiteIntegrationsModule {}
