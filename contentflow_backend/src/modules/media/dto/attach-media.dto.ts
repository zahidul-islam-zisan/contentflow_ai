import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class AttachMediaDto {
  @ApiProperty({
    format: 'uuid',
    description: 'ID of an existing MediaAsset owned by the caller',
  })
  @IsUUID()
  mediaAssetId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Optional ContentVariant ID belonging to this Content. Omit to attach directly to the Content itself.',
  })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  position = 0;
}
