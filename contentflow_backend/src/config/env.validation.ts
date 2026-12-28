import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export const NODE_ENVS = ['development', 'production', 'test'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export class EnvironmentVariables {
  @IsIn(NODE_ENVS, {
    message: `NODE_ENV must be one of: ${NODE_ENVS.join(', ')}`,
  })
  NODE_ENV: NodeEnv = 'development';

  @Type(() => Number)
  @IsInt({ message: 'PORT must be an integer' })
  @Min(1, { message: 'PORT must be >= 1' })
  @Max(65535, { message: 'PORT must be <= 65535' })
  PORT = 3000;

  @IsString()
  @IsNotEmpty({ message: 'API_PREFIX is required (e.g. api/v1)' })
  API_PREFIX = 'api/v1';

  @IsString()
  @IsNotEmpty({ message: 'DATABASE_URL is required' })
  @Matches(/^postgres(ql)?:\/\/.+/, {
    message: 'DATABASE_URL must be a valid PostgreSQL connection string',
  })
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32, {
    message: 'JWT_ACCESS_SECRET must be at least 32 characters long',
  })
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @IsNotEmpty({ message: 'JWT_ACCESS_EXPIRES_IN is required (e.g. 15m)' })
  JWT_ACCESS_EXPIRES_IN = '15m';

  @IsString()
  @MinLength(32, {
    message: 'REFRESH_TOKEN_SECRET must be at least 32 characters long',
  })
  REFRESH_TOKEN_SECRET!: string;

  @IsString()
  @IsNotEmpty({ message: 'REFRESH_TOKEN_EXPIRES_IN is required (e.g. 7d)' })
  REFRESH_TOKEN_EXPIRES_IN = '7d';

  @IsUrl(
    { require_tld: false, require_protocol: true },
    {
      message:
        'FRONTEND_URL must be a valid URL including protocol (e.g. http://localhost:5173)',
    },
  )
  FRONTEND_URL = 'http://localhost:5173';

  @IsString()
  @Matches(/^[a-fA-F0-9]{64}$/, {
    message:
      'TOKEN_ENCRYPTION_KEY must be a 64-character hexadecimal string (32 bytes)',
  })
  TOKEN_ENCRYPTION_KEY!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'UPLOAD_DIR cannot be empty when set' })
  UPLOAD_DIR = 'uploads';

  @IsOptional()
  @IsString()
  GEMINI_API_KEY?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'GEMINI_MODEL cannot be empty when set' })
  GEMINI_MODEL = 'gemini-2.5-flash';

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'GEMINI_EMBEDDING_MODEL cannot be empty when set' })
  GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return value;
  })
  @IsBoolean({ message: 'SCHEDULER_ENABLED must be a boolean' })
  SCHEDULER_ENABLED = true;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'SCHEDULER_POLL_INTERVAL_MS must be an integer' })
  @Min(5000, { message: 'SCHEDULER_POLL_INTERVAL_MS must be >= 5000' })
  @Max(3_600_000, {
    message: 'SCHEDULER_POLL_INTERVAL_MS must be <= 3600000',
  })
  SCHEDULER_POLL_INTERVAL_MS = 30_000;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return value;
  })
  @IsBoolean({ message: 'EXTERNAL_PUBLISHING_ENABLED must be a boolean' })
  EXTERNAL_PUBLISHING_ENABLED = false;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return value;
  })
  @IsBoolean({ message: 'META_LIVE_DELIVERY_ENABLED must be a boolean' })
  META_LIVE_DELIVERY_ENABLED = false;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'META_GRAPH_API_VERSION cannot be empty when set' })
  META_GRAPH_API_VERSION = 'v21.0';

  @IsOptional()
  @IsString()
  META_APP_ID?: string;

  @IsOptional()
  @IsString()
  META_APP_SECRET?: string;

  @IsOptional()
  @IsString()
  LINKEDIN_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  LINKEDIN_CLIENT_SECRET?: string;

  @IsOptional()
  @IsUrl(
    { require_tld: false, require_protocol: true },
    {
      message:
        'BACKEND_PUBLIC_URL must be a valid URL including protocol (e.g. http://localhost:3000)',
    },
  )
  BACKEND_PUBLIC_URL = 'http://localhost:3000';
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
  });

  const messages = errors.flatMap((err) =>
    Object.values(err.constraints ?? {}).map(
      (msg) => `- ${err.property}: ${msg}`,
    ),
  );

  if (
    validated.JWT_ACCESS_SECRET &&
    validated.REFRESH_TOKEN_SECRET &&
    validated.JWT_ACCESS_SECRET === validated.REFRESH_TOKEN_SECRET
  ) {
    messages.push(
      '- REFRESH_TOKEN_SECRET: must be different from JWT_ACCESS_SECRET',
    );
  }

  if (
    validated.TOKEN_ENCRYPTION_KEY &&
    (validated.TOKEN_ENCRYPTION_KEY === validated.JWT_ACCESS_SECRET ||
      validated.TOKEN_ENCRYPTION_KEY === validated.REFRESH_TOKEN_SECRET)
  ) {
    messages.push('- TOKEN_ENCRYPTION_KEY: must be distinct from JWT secrets');
  }

  if (messages.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${messages.join('\n')}\n` +
        'Check your .env file against .env.example.',
    );
  }

  return validated;
}
