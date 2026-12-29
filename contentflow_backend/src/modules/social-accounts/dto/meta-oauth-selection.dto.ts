import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CompleteMetaOAuthSelectionDto {
  @ApiProperty({ description: 'One-time Meta OAuth selection session ID' })
  @IsString()
  @IsNotEmpty()
  sessionId!: string;

  @ApiPropertyOptional({
    description: 'Selected Facebook Page ID to connect as active',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  facebookPageId?: string;

  @ApiPropertyOptional({
    description:
      'Selected linked Instagram Business Account ID to connect as active',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  instagramAccountId?: string;
}

export class MetaOAuthInstagramOptionDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional({ nullable: true })
  username!: string | null;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  profilePictureUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  followersCount!: number | null;
}

export class MetaOAuthPageOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  followersCount!: number | null;

  @ApiPropertyOptional({
    type: MetaOAuthInstagramOptionDto,
    nullable: true,
  })
  instagramBusinessAccount!: MetaOAuthInstagramOptionDto | null;
}

export class MetaOAuthSessionResponseDto {
  @ApiProperty()
  sessionId!: string;

  @ApiProperty({ enum: ['facebook', 'instagram'] })
  target!: 'facebook' | 'instagram';

  @ApiProperty()
  expiresAt!: string;

  @ApiProperty({ type: [MetaOAuthPageOptionDto] })
  pages!: MetaOAuthPageOptionDto[];
}
