import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ContentStatus,
  ContentType,
  Platform,
  VariantStatus,
} from '../../../generated/prisma/enums.js';
import { ContentMediaResponseDto } from '../../media/dto/media-response.dto.js';

export class ContentVersionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  contentId!: string;

  @ApiProperty({ example: 1 })
  versionNumber!: number;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  slug!: string | null;

  @ApiPropertyOptional({ nullable: true })
  category!: string | null;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ContentType })
  contentType!: ContentType;

  @ApiProperty({ type: 'object', additionalProperties: true })
  body!: unknown;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class ContentVariantResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  contentId!: string;

  @ApiProperty({ format: 'uuid' })
  sourceVersionId!: string;

  @ApiProperty({ enum: Platform })
  platform!: Platform;

  @ApiProperty({ enum: VariantStatus })
  status!: VariantStatus;

  @ApiPropertyOptional({ nullable: true })
  title!: string | null;

  @ApiPropertyOptional({ nullable: true })
  caption!: string | null;

  @ApiProperty({ type: [String] })
  hashtags!: string[];

  @ApiProperty({ type: 'object', additionalProperties: true })
  body!: unknown;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class ContentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  currentVersionId!: string | null;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  slug!: string | null;

  @ApiPropertyOptional({ nullable: true })
  category!: string | null;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ContentType })
  contentType!: ContentType;

  @ApiProperty({ enum: ContentStatus })
  status!: ContentStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;

  @ApiPropertyOptional({ type: ContentVersionResponseDto, nullable: true })
  currentVersion?: ContentVersionResponseDto | null;
}

export class ContentDetailResponseDto extends ContentResponseDto {
  @ApiProperty({ type: [ContentVariantResponseDto] })
  variants!: ContentVariantResponseDto[];

  @ApiProperty({ type: [ContentMediaResponseDto] })
  mediaLinks!: ContentMediaResponseDto[];
}

export class PaginatedContentResponseDto {
  @ApiProperty({ type: [ContentResponseDto] })
  items!: ContentResponseDto[];

  @ApiProperty({
    example: { total: 1, page: 1, limit: 20, totalPages: 1 },
  })
  meta!: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}
