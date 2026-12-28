-- CreateEnum
CREATE TYPE "PublishBehavior" AS ENUM ('DRAFT', 'PUBLISH', 'SCHEDULE');

-- CreateEnum
CREATE TYPE "AiReplyMode" AS ENUM ('AUTOMATIC', 'MANUAL');

-- CreateEnum
CREATE TYPE "AiHandoverPolicy" AS ENUM ('LOW_CONFIDENCE', 'KEYWORDS', 'ALWAYS');

-- CreateEnum
CREATE TYPE "NotificationTone" AS ENUM ('INFO', 'SUCCESS', 'WARNING', 'DANGER');

-- CreateEnum
CREATE TYPE "SocialAccountPlatform" AS ENUM ('FACEBOOK', 'LINKEDIN', 'INSTAGRAM');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('CONNECTED', 'DISCONNECTED', 'EXPIRED', 'ERROR');

-- CreateEnum
CREATE TYPE "WebsiteType" AS ENUM ('WORDPRESS', 'CUSTOM_API');

-- CreateEnum
CREATE TYPE "WebsiteAuthType" AS ENUM ('NONE', 'BEARER_TOKEN', 'API_KEY_HEADER', 'BASIC_AUTH');

-- CreateTable
CREATE TABLE "workspace_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organization_name" TEXT,
    "default_language" TEXT NOT NULL DEFAULT 'English',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "default_tone" TEXT NOT NULL DEFAULT 'Professional',
    "default_website_id" UUID,
    "default_publish_behavior" "PublishBehavior" NOT NULL DEFAULT 'DRAFT',
    "default_platforms" "SocialAccountPlatform"[] DEFAULT ARRAY[]::"SocialAccountPlatform"[],
    "auto_publish" BOOLEAN NOT NULL DEFAULT false,
    "best_time_optimization" BOOLEAN NOT NULL DEFAULT true,
    "seo_auto_meta" BOOLEAN NOT NULL DEFAULT true,
    "seo_auto_slug" BOOLEAN NOT NULL DEFAULT true,
    "ai_default_mode" "AiReplyMode" NOT NULL DEFAULT 'MANUAL',
    "ai_default_tone" TEXT NOT NULL DEFAULT 'Professional',
    "ai_confidence_threshold" DOUBLE PRECISION NOT NULL DEFAULT 0.75,
    "ai_handover_policy" "AiHandoverPolicy" NOT NULL DEFAULT 'LOW_CONFIDENCE',
    "kb_auto_reindex" BOOLEAN NOT NULL DEFAULT true,
    "kb_stale_reminder" BOOLEAN NOT NULL DEFAULT true,
    "notify_incoming_messages" BOOLEAN NOT NULL DEFAULT true,
    "notify_pending_approvals" BOOLEAN NOT NULL DEFAULT true,
    "notify_publish_success" BOOLEAN NOT NULL DEFAULT true,
    "notify_publish_failures" BOOLEAN NOT NULL DEFAULT true,
    "notify_automation_errors" BOOLEAN NOT NULL DEFAULT true,
    "notify_weekly_digest" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "tone" "NotificationTone" NOT NULL DEFAULT 'INFO',
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMPTZ(3),
    "entity_type" TEXT,
    "entity_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social_accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "platform" "SocialAccountPlatform" NOT NULL,
    "external_account_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "handle" TEXT,
    "avatar_url" TEXT,
    "followers_count" INTEGER,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
    "encrypted_access_token" TEXT,
    "encrypted_refresh_token" TEXT,
    "token_expires_at" TIMESTAMPTZ(3),
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "connected_at" TIMESTAMPTZ(3),
    "last_synced_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "social_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "website_integrations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "site_url" TEXT NOT NULL,
    "type" "WebsiteType" NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
    "is_publishing_active" BOOLEAN NOT NULL DEFAULT true,
    "default_category" TEXT NOT NULL DEFAULT 'News',
    "wp_username" TEXT,
    "auth_type" "WebsiteAuthType",
    "api_base_url" TEXT,
    "publish_endpoint" TEXT,
    "encrypted_credentials" TEXT,
    "connected_at" TIMESTAMPTZ(3),
    "last_sync_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "website_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_preferences_user_id_key" ON "workspace_preferences"("user_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "social_accounts_user_id_platform_status_idx" ON "social_accounts"("user_id", "platform", "status");

-- CreateIndex
CREATE INDEX "social_accounts_user_id_status_idx" ON "social_accounts"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "social_accounts_user_id_platform_external_account_id_key" ON "social_accounts"("user_id", "platform", "external_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "social_accounts_id_user_id_key" ON "social_accounts"("id", "user_id");

-- CreateIndex
CREATE INDEX "website_integrations_user_id_type_status_idx" ON "website_integrations"("user_id", "type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "website_integrations_user_id_site_url_key" ON "website_integrations"("user_id", "site_url");

-- CreateIndex
CREATE UNIQUE INDEX "website_integrations_id_user_id_key" ON "website_integrations"("id", "user_id");

-- AddForeignKey
ALTER TABLE "workspace_preferences" ADD CONSTRAINT "workspace_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_preferences" ADD CONSTRAINT "workspace_preferences_default_website_id_user_id_fkey" FOREIGN KEY ("default_website_id", "user_id") REFERENCES "website_integrations"("id", "user_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "website_integrations" ADD CONSTRAINT "website_integrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Database-level CHECK constraints for data integrity and sealed secret formats
ALTER TABLE "workspace_preferences" ADD CONSTRAINT "workspace_preferences_confidence_threshold_check" CHECK ("ai_confidence_threshold" >= 0.0 AND "ai_confidence_threshold" <= 1.0);
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_read_at_consistency_check" CHECK ("is_read" = true OR "read_at" IS NULL);
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_followers_non_negative_check" CHECK ("followers_count" IS NULL OR "followers_count" >= 0);
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_encrypted_access_token_format_check" CHECK ("encrypted_access_token" IS NULL OR "encrypted_access_token" LIKE 'v1:%');
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_encrypted_refresh_token_format_check" CHECK ("encrypted_refresh_token" IS NULL OR "encrypted_refresh_token" LIKE 'v1:%');
ALTER TABLE "website_integrations" ADD CONSTRAINT "website_integrations_encrypted_credentials_format_check" CHECK ("encrypted_credentials" IS NULL OR "encrypted_credentials" LIKE 'v1:%');
ALTER TABLE "website_integrations" ADD CONSTRAINT "website_integrations_type_fields_check" CHECK (("type" = 'WORDPRESS' AND "auth_type" IS NULL AND "api_base_url" IS NULL AND "publish_endpoint" IS NULL) OR ("type" = 'CUSTOM_API' AND "wp_username" IS NULL));
