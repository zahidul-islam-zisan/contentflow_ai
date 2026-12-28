import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationTone } from '../../../generated/prisma/enums.js';

export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  category!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  detail!: string;

  @ApiProperty({ enum: NotificationTone })
  tone!: NotificationTone;

  @ApiProperty()
  isRead!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  readAt!: Date | null;

  @ApiPropertyOptional({ nullable: true })
  entityType!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  entityId!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class PaginatedNotificationsResponseDto {
  @ApiProperty({ type: [NotificationResponseDto] })
  items!: NotificationResponseDto[];

  @ApiProperty({
    example: { total: 1, page: 1, limit: 20, totalPages: 1 },
  })
  meta!: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };

  @ApiProperty({ example: 1 })
  unreadCount!: number;
}

export class MarkAllNotificationsReadResponseDto {
  @ApiProperty({ example: 3 })
  updatedCount!: number;
}
