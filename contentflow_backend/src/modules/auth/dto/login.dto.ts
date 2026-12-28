import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'admin@dailyhorizon.news',
    description: 'Administrator email address',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email!: string;

  @ApiProperty({
    example: 'StrongAdminPass!2026',
    description: 'Administrator password',
    format: 'password',
  })
  @IsString()
  @IsNotEmpty({ message: 'Password is required.' })
  password!: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description: 'Persist refresh cookie across browser restarts',
  })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}
