import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, WebsiteIntegration } from '../../generated/prisma/client.js';
import {
  ConnectionStatus,
  WebsiteAuthType,
  WebsiteType,
} from '../../generated/prisma/enums.js';
import { EncryptionService } from '../../common/crypto/encryption.service.js';
import { PrismaService } from '../../database/prisma.service.js';
import { WebsitePublisherService } from '../../integrations/publishers/website-publisher.service.js';
import type {
  CreateWebsiteIntegrationDto,
  ListWebsiteIntegrationsDto,
} from './dto/create-website-integration.dto.js';
import type {
  ReconnectWebsiteIntegrationDto,
  UpdateWebsiteIntegrationDto,
} from './dto/update-website-integration.dto.js';
import type {
  WebsiteIntegrationResponseDto,
  WebsiteTestConnectionResponseDto,
} from './dto/website-integration-response.dto.js';

interface WebsiteSecretInput {
  type?: WebsiteType;
  wpUsername?: string | null;
  applicationPassword?: string;
  authType?: WebsiteAuthType | null;
  apiBaseUrl?: string | null;
  publishEndpoint?: string | null;
  apiToken?: string;
  apiKeyHeader?: string;
  basicUsername?: string;
}

interface NormalizedWebsiteConfig {
  wpUsername: string | null;
  authType: WebsiteAuthType | null;
  apiBaseUrl: string | null;
  publishEndpoint: string | null;
  encryptedCredentials: string | null | undefined;
}

function isPrismaError(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

function hasText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function toWebsiteIntegrationResponse(
  record: WebsiteIntegration,
): WebsiteIntegrationResponseDto {
  return {
    id: record.id,
    userId: record.userId,
    name: record.name,
    siteUrl: record.siteUrl,
    type: record.type,
    status: record.status,
    isPublishingActive: record.isPublishingActive,
    defaultCategory: record.defaultCategory,
    wpUsername: record.wpUsername,
    authType: record.authType,
    apiBaseUrl: record.apiBaseUrl,
    publishEndpoint: record.publishEndpoint,
    hasCredentials: Boolean(record.encryptedCredentials),
    connectedAt: record.connectedAt,
    lastSyncAt: record.lastSyncAt,
    lastError: record.lastError,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

@Injectable()
export class WebsiteIntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
    @Optional() private readonly websitePublisher?: WebsitePublisherService,
  ) {}

  private async findOwnedOrThrow(
    userId: string,
    id: string,
  ): Promise<WebsiteIntegration> {
    const record = await this.prisma.websiteIntegration.findFirst({
      where: { id, userId },
    });
    if (!record) {
      throw new NotFoundException('Website integration not found.');
    }
    return record;
  }

  private normalizeWordPressConfig(
    input: WebsiteSecretInput,
    existing?: WebsiteIntegration,
  ): NormalizedWebsiteConfig {
    if (
      input.authType != null ||
      input.apiBaseUrl != null ||
      input.publishEndpoint != null ||
      input.apiToken !== undefined ||
      input.apiKeyHeader !== undefined ||
      input.basicUsername !== undefined
    ) {
      throw new BadRequestException(
        'WordPress integrations cannot set custom API fields.',
      );
    }

    const wpUsername =
      input.wpUsername !== undefined
        ? input.wpUsername
        : (existing?.wpUsername ?? null);
    if (!hasText(wpUsername)) {
      throw new BadRequestException(
        'wpUsername is required for WordPress integrations.',
      );
    }

    const typeChanged =
      existing !== undefined && existing.type !== WebsiteType.WORDPRESS;
    const requirePassword = existing === undefined || typeChanged;
    if (requirePassword && !hasText(input.applicationPassword)) {
      throw new BadRequestException(
        'applicationPassword is required for WordPress integrations.',
      );
    }

    const encryptedCredentials = hasText(input.applicationPassword)
      ? this.encryptionService.encryptJson({
          applicationPassword: input.applicationPassword,
        })
      : undefined;

    return {
      wpUsername,
      authType: null,
      apiBaseUrl: null,
      publishEndpoint: null,
      encryptedCredentials,
    };
  }

  private tryReadExistingApiKeyPayload(
    existing?: WebsiteIntegration,
  ): { apiKey?: string; headerName?: string } | null {
    if (
      !existing?.encryptedCredentials ||
      existing.authType !== WebsiteAuthType.API_KEY_HEADER
    ) {
      return null;
    }
    try {
      return this.encryptionService.decryptJson<{
        apiKey?: string;
        headerName?: string;
      }>(existing.encryptedCredentials);
    } catch {
      return null;
    }
  }

  private sealCustomApiCredentials(
    authType: WebsiteAuthType,
    input: WebsiteSecretInput,
    requireSecret: boolean,
    existing?: WebsiteIntegration,
  ): string | null | undefined {
    if (authType === WebsiteAuthType.NONE) {
      if (
        input.apiToken !== undefined ||
        input.apiKeyHeader !== undefined ||
        input.basicUsername !== undefined
      ) {
        throw new BadRequestException(
          'Credential fields are not allowed when authType is NONE.',
        );
      }
      return null;
    }

    if (authType === WebsiteAuthType.BEARER_TOKEN) {
      if (requireSecret && !hasText(input.apiToken)) {
        throw new BadRequestException(
          'apiToken is required for BEARER_TOKEN authentication.',
        );
      }
      return hasText(input.apiToken)
        ? this.encryptionService.encryptJson({ token: input.apiToken })
        : undefined;
    }

    if (authType === WebsiteAuthType.API_KEY_HEADER) {
      if (requireSecret && !hasText(input.apiToken)) {
        throw new BadRequestException(
          'apiToken is required for API_KEY_HEADER authentication.',
        );
      }
      const existingPayload = this.tryReadExistingApiKeyPayload(existing);
      if (hasText(input.apiToken)) {
        return this.encryptionService.encryptJson({
          apiKey: input.apiToken,
          headerName:
            input.apiKeyHeader ?? existingPayload?.headerName ?? 'X-API-Key',
        });
      }
      if (hasText(input.apiKeyHeader)) {
        if (!hasText(existingPayload?.apiKey)) {
          throw new BadRequestException(
            'apiToken is required when setting apiKeyHeader without stored credentials.',
          );
        }
        return this.encryptionService.encryptJson({
          apiKey: existingPayload.apiKey,
          headerName: input.apiKeyHeader,
        });
      }
      return undefined;
    }

    if (
      requireSecret &&
      (!hasText(input.basicUsername) || !hasText(input.apiToken))
    ) {
      throw new BadRequestException(
        'basicUsername and apiToken are required for BASIC_AUTH authentication.',
      );
    }
    if (hasText(input.basicUsername) !== hasText(input.apiToken)) {
      throw new BadRequestException(
        'Provide both basicUsername and apiToken together for BASIC_AUTH.',
      );
    }
    return hasText(input.basicUsername) && hasText(input.apiToken)
      ? this.encryptionService.encryptJson({
          username: input.basicUsername,
          password: input.apiToken,
        })
      : undefined;
  }

  private normalizeCustomApiConfig(
    input: WebsiteSecretInput,
    existing?: WebsiteIntegration,
  ): NormalizedWebsiteConfig {
    if (input.wpUsername != null || input.applicationPassword !== undefined) {
      throw new BadRequestException(
        'Custom API integrations cannot set WordPress fields.',
      );
    }

    const authType =
      input.authType !== undefined
        ? input.authType
        : (existing?.authType ?? null);
    const apiBaseUrl =
      input.apiBaseUrl !== undefined
        ? input.apiBaseUrl
        : (existing?.apiBaseUrl ?? null);
    const publishEndpoint =
      input.publishEndpoint !== undefined
        ? input.publishEndpoint
        : (existing?.publishEndpoint ?? null);

    if (!authType || !hasText(apiBaseUrl) || !hasText(publishEndpoint)) {
      throw new BadRequestException(
        'authType, apiBaseUrl, and publishEndpoint are required for Custom API integrations.',
      );
    }

    const typeChanged =
      existing !== undefined && existing.type !== WebsiteType.CUSTOM_API;
    const authChanged =
      existing !== undefined && existing.authType !== authType;
    const encryptedCredentials = this.sealCustomApiCredentials(
      authType,
      input,
      existing === undefined || typeChanged || authChanged,
      existing,
    );

    return {
      wpUsername: null,
      authType,
      apiBaseUrl,
      publishEndpoint,
      encryptedCredentials,
    };
  }

  private validateAndSealConfig(
    type: WebsiteType,
    input: WebsiteSecretInput,
    existing?: WebsiteIntegration,
  ): NormalizedWebsiteConfig {
    return type === WebsiteType.WORDPRESS
      ? this.normalizeWordPressConfig(input, existing)
      : this.normalizeCustomApiConfig(input, existing);
  }

  /** Creates a website integration and seals credentials with AES-256-GCM. */
  async create(
    userId: string,
    dto: CreateWebsiteIntegrationDto,
  ): Promise<WebsiteIntegrationResponseDto> {
    const normalized = this.validateAndSealConfig(dto.type, dto);
    const now = new Date();

    try {
      const created = await this.prisma.websiteIntegration.create({
        data: {
          userId,
          name: dto.name,
          siteUrl: dto.siteUrl,
          type: dto.type,
          status: ConnectionStatus.CONNECTED,
          isPublishingActive: dto.isPublishingActive ?? true,
          defaultCategory: dto.defaultCategory ?? 'News',
          wpUsername: normalized.wpUsername,
          authType: normalized.authType,
          apiBaseUrl: normalized.apiBaseUrl,
          publishEndpoint: normalized.publishEndpoint,
          encryptedCredentials: normalized.encryptedCredentials ?? null,
          connectedAt: now,
          lastSyncAt: now,
        },
      });
      return toWebsiteIntegrationResponse(created);
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new ConflictException(
          'A website integration with this site URL already exists.',
        );
      }
      throw error;
    }
  }

  /** Lists user-owned website integrations without exposing encrypted secrets. */
  async list(
    userId: string,
    query: ListWebsiteIntegrationsDto,
  ): Promise<WebsiteIntegrationResponseDto[]> {
    const rows = await this.prisma.websiteIntegration.findMany({
      where: {
        userId,
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toWebsiteIntegrationResponse);
  }

  /** Retrieves a single owned website integration with masked credentials. */
  async findOne(
    userId: string,
    id: string,
  ): Promise<WebsiteIntegrationResponseDto> {
    const row = await this.findOwnedOrThrow(userId, id);
    return toWebsiteIntegrationResponse(row);
  }

  /** Updates configuration and preserves existing credentials unless rotated. */
  async update(
    userId: string,
    id: string,
    dto: UpdateWebsiteIntegrationDto,
  ): Promise<WebsiteIntegrationResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const targetType = dto.type ?? existing.type;
    const normalized = this.validateAndSealConfig(targetType, dto, existing);

    try {
      const updated = await this.prisma.websiteIntegration.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.siteUrl !== undefined ? { siteUrl: dto.siteUrl } : {}),
          type: targetType,
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.isPublishingActive !== undefined
            ? { isPublishingActive: dto.isPublishingActive }
            : {}),
          ...(dto.defaultCategory !== undefined
            ? { defaultCategory: dto.defaultCategory }
            : {}),
          wpUsername: normalized.wpUsername,
          authType: normalized.authType,
          apiBaseUrl: normalized.apiBaseUrl,
          publishEndpoint: normalized.publishEndpoint,
          ...(normalized.encryptedCredentials !== undefined
            ? { encryptedCredentials: normalized.encryptedCredentials }
            : {}),
          ...(dto.lastError !== undefined ? { lastError: dto.lastError } : {}),
        },
      });
      return toWebsiteIntegrationResponse(updated);
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new ConflictException(
          'A website integration with this site URL already exists.',
        );
      }
      throw error;
    }
  }

  /** Verifies URL & sealed credential readiness locally before external publishing adapter exists. */
  async testConnection(
    userId: string,
    id: string,
  ): Promise<WebsiteTestConnectionResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const checkedAt = new Date();
    const needsCredentials =
      existing.type === WebsiteType.WORDPRESS ||
      existing.authType !== WebsiteAuthType.NONE;

    let failureReason: string | null = null;
    let decryptedCreds: Record<string, unknown> | null = null;
    if (needsCredentials && !existing.encryptedCredentials) {
      failureReason =
        'Missing sealed credentials for this website integration.';
    } else if (existing.encryptedCredentials) {
      try {
        const decrypted = this.encryptionService.decryptJson<
          Record<string, unknown>
        >(existing.encryptedCredentials);
        if (!decrypted || Object.keys(decrypted).length === 0) {
          failureReason = 'Stored credentials payload is empty.';
        } else {
          decryptedCreds = decrypted;
        }
      } catch {
        failureReason = 'Stored credentials could not be decrypted.';
      }
    }

    let successMessage = `${existing.name} configuration and credentials verified.`;
    if (!failureReason && this.websitePublisher?.isLiveEnabled()) {
      const probe = await this.websitePublisher.testConnection(
        existing,
        decryptedCreds,
      );
      if (!probe.ok) {
        failureReason = probe.message;
      } else {
        successMessage = probe.message;
      }
    }

    if (failureReason) {
      const failed = await this.prisma.websiteIntegration.update({
        where: { id: existing.id },
        data: { status: ConnectionStatus.ERROR, lastError: failureReason },
      });
      return {
        success: false,
        message: failureReason,
        checkedAt,
        integration: toWebsiteIntegrationResponse(failed),
      };
    }

    const updated = await this.prisma.websiteIntegration.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.CONNECTED,
        connectedAt: existing.connectedAt ?? checkedAt,
        lastSyncAt: checkedAt,
        lastError: null,
      },
    });
    return {
      success: true,
      message: successMessage,
      checkedAt,
      integration: toWebsiteIntegrationResponse(updated),
    };
  }

  /** Disconnects a website integration and pauses publishing. */
  async disconnect(
    userId: string,
    id: string,
  ): Promise<WebsiteIntegrationResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const updated = await this.prisma.websiteIntegration.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.DISCONNECTED,
        isPublishingActive: false,
        lastError: null,
      },
    });
    return toWebsiteIntegrationResponse(updated);
  }

  /** Reconnects a website integration and optionally seals rotated credentials. */
  async reconnect(
    userId: string,
    id: string,
    dto: ReconnectWebsiteIntegrationDto,
  ): Promise<WebsiteIntegrationResponseDto> {
    const existing = await this.findOwnedOrThrow(userId, id);
    const now = new Date();
    let rotatedCredentials: string | null | undefined;

    if (existing.type === WebsiteType.WORDPRESS) {
      if (
        dto.apiToken !== undefined ||
        dto.apiKeyHeader !== undefined ||
        dto.basicUsername !== undefined
      ) {
        throw new BadRequestException(
          'Custom API credentials cannot be applied to a WordPress integration.',
        );
      }
      if (hasText(dto.applicationPassword)) {
        rotatedCredentials = this.encryptionService.encryptJson({
          applicationPassword: dto.applicationPassword,
        });
      }
    } else if (existing.authType) {
      if (dto.applicationPassword !== undefined) {
        throw new BadRequestException(
          'WordPress applicationPassword cannot be applied to a Custom API integration.',
        );
      }
      rotatedCredentials = this.sealCustomApiCredentials(
        existing.authType,
        dto,
        false,
        existing,
      );
    }

    const updated = await this.prisma.websiteIntegration.update({
      where: { id: existing.id },
      data: {
        status: ConnectionStatus.CONNECTED,
        isPublishingActive: true,
        connectedAt: now,
        lastSyncAt: now,
        lastError: null,
        ...(rotatedCredentials !== undefined
          ? { encryptedCredentials: rotatedCredentials }
          : {}),
      },
    });
    return toWebsiteIntegrationResponse(updated);
  }

  /** Deletes an owned integration unless set as defaultWebsiteId or used by publishing jobs. */
  async remove(userId: string, id: string): Promise<void> {
    try {
      const result = await this.prisma.websiteIntegration.deleteMany({
        where: { id, userId },
      });
      if (result.count === 0) {
        throw new NotFoundException('Website integration not found.');
      }
    } catch (error) {
      if (isPrismaError(error, 'P2003')) {
        throw new ConflictException(
          'Cannot delete website integration while assigned as default website or referenced by publishing jobs.',
        );
      }
      throw error;
    }
  }
}
