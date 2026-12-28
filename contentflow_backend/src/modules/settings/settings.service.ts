import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { SettingsResponseDto } from './dto/settings-response.dto.js';
import type { UpdateSettingsDto } from './dto/update-settings.dto.js';

const SETTINGS_INCLUDE = {
  defaultWebsite: {
    select: {
      id: true,
      name: true,
      siteUrl: true,
      type: true,
      status: true,
    },
  },
} satisfies Prisma.WorkspacePreferenceInclude;

const SETTINGS_FIELDS: readonly (keyof UpdateSettingsDto)[] = [
  'organizationName',
  'defaultLanguage',
  'timezone',
  'defaultTone',
  'defaultWebsiteId',
  'defaultPublishBehavior',
  'defaultPlatforms',
  'autoPublish',
  'bestTimeOptimization',
  'seoAutoMeta',
  'seoAutoSlug',
  'aiDefaultMode',
  'aiDefaultTone',
  'aiConfidenceThreshold',
  'aiHandoverPolicy',
  'kbAutoReindex',
  'kbStaleReminder',
  'notifyIncomingMessages',
  'notifyPendingApprovals',
  'notifyPublishSuccess',
  'notifyPublishFailures',
  'notifyAutomationErrors',
  'notifyWeeklyDigest',
];

function buildSettingsPatch(
  dto: UpdateSettingsDto,
): Prisma.WorkspacePreferenceUncheckedUpdateInput {
  const patch: Record<string, unknown> = {};
  for (const field of SETTINGS_FIELDS) {
    const value = dto[field];
    if (value !== undefined) {
      patch[field] = value;
    }
  }
  return patch as Prisma.WorkspacePreferenceUncheckedUpdateInput;
}

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the user's workspace preferences, auto-provisioning defaults on first read. */
  async getSettings(userId: string): Promise<SettingsResponseDto> {
    return this.prisma.workspacePreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
      include: SETTINGS_INCLUDE,
    });
  }

  /** Updates workspace preferences after verifying ownership of any non-null defaultWebsiteId. */
  async updateSettings(
    userId: string,
    dto: UpdateSettingsDto,
  ): Promise<SettingsResponseDto> {
    if (dto.defaultWebsiteId !== undefined && dto.defaultWebsiteId !== null) {
      const ownedWebsite = await this.prisma.websiteIntegration.findFirst({
        where: { id: dto.defaultWebsiteId, userId },
        select: { id: true },
      });
      if (!ownedWebsite) {
        throw new NotFoundException('Default website integration not found.');
      }
    }

    const patch = buildSettingsPatch(dto);
    const createData = {
      userId,
      ...patch,
    } as Prisma.WorkspacePreferenceUncheckedCreateInput;

    return this.prisma.workspacePreference.upsert({
      where: { userId },
      update: patch,
      create: createData,
      include: SETTINGS_INCLUDE,
    });
  }
}
