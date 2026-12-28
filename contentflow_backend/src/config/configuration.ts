import type { NodeEnv } from './env.validation.js';

export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  apiPrefix: string;
  databaseUrl: string;
  frontendUrl: string;
  jwt: {
    accessSecret: string;
    accessExpiresIn: string;
    refreshSecret: string;
    refreshExpiresIn: string;
  };
  encryption: {
    tokenKey: string;
  };
  uploadDir: string;
  gemini: {
    apiKey: string | null;
    model: string;
    embeddingModel: string;
    embeddingDimensions: number;
  };
  scheduler: {
    enabled: boolean;
    pollIntervalMs: number;
  };
  integrations: {
    externalPublishingEnabled: boolean;
    metaLiveDeliveryEnabled: boolean;
    metaGraphApiVersion: string;
    metaAppId: string | null;
    metaAppSecret: string | null;
    linkedinClientId: string | null;
    linkedinClientSecret: string | null;
    backendPublicUrl: string;
  };
}

function parseBoolEnv(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return fallback;
}

export default (): AppConfig => ({
  nodeEnv: (process.env.NODE_ENV as NodeEnv) ?? 'development',
  port: Number.parseInt(process.env.PORT ?? '3000', 10),
  apiPrefix: (process.env.API_PREFIX ?? 'api/v1').replace(/^\/+|\/+$/g, ''),
  databaseUrl: process.env.DATABASE_URL ?? '',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshSecret: process.env.REFRESH_TOKEN_SECRET ?? '',
    refreshExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN ?? '7d',
  },
  encryption: {
    tokenKey: process.env.TOKEN_ENCRYPTION_KEY ?? '',
  },
  uploadDir: (process.env.UPLOAD_DIR ?? 'uploads').trim() || 'uploads',
  gemini: {
    apiKey: process.env.GEMINI_API_KEY?.trim() || null,
    model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    embeddingModel:
      process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001',
    embeddingDimensions: 768,
  },
  scheduler: {
    enabled: parseBoolEnv(process.env.SCHEDULER_ENABLED, true),
    pollIntervalMs: Number.parseInt(
      process.env.SCHEDULER_POLL_INTERVAL_MS ?? '30000',
      10,
    ),
  },
  integrations: {
    externalPublishingEnabled: parseBoolEnv(
      process.env.EXTERNAL_PUBLISHING_ENABLED,
      false,
    ),
    metaLiveDeliveryEnabled: parseBoolEnv(
      process.env.META_LIVE_DELIVERY_ENABLED,
      false,
    ),
    metaGraphApiVersion:
      process.env.META_GRAPH_API_VERSION?.trim() || 'v21.0',
    metaAppId: process.env.META_APP_ID?.trim() || null,
    metaAppSecret: process.env.META_APP_SECRET?.trim() || null,
    linkedinClientId: process.env.LINKEDIN_CLIENT_ID?.trim() || null,
    linkedinClientSecret: process.env.LINKEDIN_CLIENT_SECRET?.trim() || null,
    backendPublicUrl: (
      process.env.BACKEND_PUBLIC_URL?.trim() || 'http://localhost:3000'
    ).replace(/\/+$/, ''),
  },
});
