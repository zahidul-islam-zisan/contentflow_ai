-- CreateEnum
CREATE TYPE "PublishingTargetType" AS ENUM ('SOCIAL_ACCOUNT', 'WEBSITE_INTEGRATION');

-- CreateEnum
CREATE TYPE "PublishingStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'QUEUED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "publishing_jobs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "source_version_id" UUID NOT NULL,
    "content_variant_id" UUID,
    "target_type" "PublishingTargetType" NOT NULL,
    "social_account_id" UUID,
    "website_integration_id" UUID,
    "platform" "Platform" NOT NULL,
    "status" "PublishingStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduled_at" TIMESTAMPTZ(3),
    "queued_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "next_retry_at" TIMESTAMPTZ(3),
    "idempotency_key" TEXT,
    "external_post_id" TEXT,
    "external_post_url" TEXT,
    "error_message" TEXT,
    "payload_snapshot" JSONB NOT NULL,
    "latest_reach" INTEGER NOT NULL DEFAULT 0,
    "latest_likes" INTEGER NOT NULL DEFAULT 0,
    "latest_comments" INTEGER NOT NULL DEFAULT 0,
    "latest_shares" INTEGER NOT NULL DEFAULT 0,
    "metrics_synced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "publishing_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_metric_snapshots" (
    "id" UUID NOT NULL,
    "publishing_job_id" UUID NOT NULL,
    "captured_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "comments" INTEGER NOT NULL DEFAULT 0,
    "shares" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "raw_metrics" JSONB,

    CONSTRAINT "publication_metric_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "publishing_jobs_user_id_status_scheduled_at_idx" ON "publishing_jobs"("user_id", "status", "scheduled_at");

-- CreateIndex
CREATE INDEX "publishing_jobs_user_id_target_type_status_updated_at_idx" ON "publishing_jobs"("user_id", "target_type", "status", "updated_at");

-- CreateIndex
CREATE INDEX "publishing_jobs_user_id_platform_status_published_at_idx" ON "publishing_jobs"("user_id", "platform", "status", "published_at");

-- CreateIndex
CREATE INDEX "publishing_jobs_user_id_status_latest_reach_idx" ON "publishing_jobs"("user_id", "status", "latest_reach");

-- CreateIndex
CREATE INDEX "publishing_jobs_content_id_source_version_id_idx" ON "publishing_jobs"("content_id", "source_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "publishing_jobs_user_id_idempotency_key_key" ON "publishing_jobs"("user_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "publication_metric_snapshots_publishing_job_id_captured_at_idx" ON "publication_metric_snapshots"("publishing_job_id", "captured_at");

-- CreateIndex
CREATE UNIQUE INDEX "content_variants_id_content_id_key" ON "content_variants"("id", "content_id");

-- CreateIndex
CREATE UNIQUE INDEX "contents_id_user_id_key" ON "contents"("id", "user_id");

-- AddForeignKey
ALTER TABLE "publishing_jobs" ADD CONSTRAINT "publishing_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_jobs" ADD CONSTRAINT "publishing_jobs_content_id_user_id_fkey" FOREIGN KEY ("content_id", "user_id") REFERENCES "contents"("id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "publishing_jobs" ADD CONSTRAINT "publishing_jobs_source_version_id_content_id_fkey" FOREIGN KEY ("source_version_id", "content_id") REFERENCES "content_versions"("id", "content_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "publishing_jobs" ADD CONSTRAINT "publishing_jobs_content_variant_id_content_id_fkey" FOREIGN KEY ("content_variant_id", "content_id") REFERENCES "content_variants"("id", "content_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "publishing_jobs" ADD CONSTRAINT "publishing_jobs_social_account_id_user_id_fkey" FOREIGN KEY ("social_account_id", "user_id") REFERENCES "social_accounts"("id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "publishing_jobs" ADD CONSTRAINT "publishing_jobs_website_integration_id_user_id_fkey" FOREIGN KEY ("website_integration_id", "user_id") REFERENCES "website_integrations"("id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "publication_metric_snapshots" ADD CONSTRAINT "publication_metric_snapshots_publishing_job_id_fkey" FOREIGN KEY ("publishing_job_id") REFERENCES "publishing_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "publishing_jobs"
ADD CONSTRAINT "publishing_jobs_target_xor_check"
CHECK (
  ("target_type" = 'SOCIAL_ACCOUNT' AND "social_account_id" IS NOT NULL AND "website_integration_id" IS NULL)
  OR
  ("target_type" = 'WEBSITE_INTEGRATION' AND "website_integration_id" IS NOT NULL AND "social_account_id" IS NULL)
);

ALTER TABLE "publishing_jobs"
ADD CONSTRAINT "publishing_jobs_platform_target_check"
CHECK (
  ("target_type" = 'WEBSITE_INTEGRATION' AND "platform" = 'WEBSITE')
  OR
  ("target_type" = 'SOCIAL_ACCOUNT' AND "platform" IN ('FACEBOOK', 'LINKEDIN', 'INSTAGRAM'))
);

ALTER TABLE "publishing_jobs"
ADD CONSTRAINT "publishing_jobs_attempts_check"
CHECK ("attempt_count" >= 0 AND "max_attempts" >= 1 AND "attempt_count" <= "max_attempts");

ALTER TABLE "publishing_jobs"
ADD CONSTRAINT "publishing_jobs_timestamps_check"
CHECK (
  ("status" <> 'SCHEDULED' OR "scheduled_at" IS NOT NULL)
  AND
  ("status" <> 'PUBLISHED' OR "published_at" IS NOT NULL)
);

ALTER TABLE "publishing_jobs"
ADD CONSTRAINT "publishing_jobs_metrics_non_negative_check"
CHECK (
  "latest_reach" >= 0
  AND "latest_likes" >= 0
  AND "latest_comments" >= 0
  AND "latest_shares" >= 0
);

ALTER TABLE "publication_metric_snapshots"
ADD CONSTRAINT "publication_metric_snapshots_non_negative_check"
CHECK (
  "reach" >= 0
  AND "impressions" >= 0
  AND "likes" >= 0
  AND "comments" >= 0
  AND "shares" >= 0
  AND "clicks" >= 0
);
