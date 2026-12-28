import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { PrismaService } from '../../database/prisma.service.js';
import { HealthResponseDto } from './dto/health-response.dto.js';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Check application and PostgreSQL connectivity health',
  })
  @ApiOkResponse({
    description: 'Application and database are healthy',
    type: HealthResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Database connectivity check failed',
    type: HealthResponseDto,
  })
  async check(
    @Res({ passthrough: true }) res: Response,
  ): Promise<HealthResponseDto> {
    const dbUp = await this.prisma.isHealthy();
    if (!dbUp) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return {
      status: dbUp ? 'ok' : 'degraded',
      database: dbUp ? 'up' : 'down',
      environment: this.configService.get<string>('nodeEnv') ?? 'development',
      timestamp: new Date().toISOString(),
    };
  }
}
