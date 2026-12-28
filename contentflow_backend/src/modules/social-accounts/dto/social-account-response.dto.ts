import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ConnectionStatus,
  SocialAccountPlatform,
} from '../../../generated/prisma/enums.js';

export class SocialAccountResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ enum: SocialAccountPlatform })
  platform!: SocialAccountPlatform;

  @ApiProperty()
  externalAccountId!: string;

  @ApiProperty()
  displayName!: string;

  @ApiPropertyOptional({ nullable: true })
  handle!: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  followersCount!: number | null;

  @ApiProperty({ enum: ConnectionStatus })
  status!: ConnectionStatus;

  @ApiProperty({ description: 'True when an encrypted access token is stored' })
  hasAccessToken!: boolean;

  @ApiProperty({
    description: 'True when an encrypted refresh token is stored',
  })
  hasRefreshToken!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  tokenExpiresAt!: Date | null;

  @ApiProperty({ type: [String] })
  scopes!: string[];

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  connectedAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastSyncedAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  lastError!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}
