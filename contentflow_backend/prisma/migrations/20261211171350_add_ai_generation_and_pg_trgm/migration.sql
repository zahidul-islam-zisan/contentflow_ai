-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "AiGenerationTaskType" AS ENUM ('GENERATE_ARTICLE', 'REWRITE_NEWS', 'SUMMARIZE_NEWS', 'GENERATE_CAPTIONS', 'GENERATE_HASHTAGS', 'SEO_OPTIMIZATION', 'GENERATE_REPLY');

-- CreateEnum
CREATE TYPE "AiGenerationStatus" AS ENUM ('SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "ai_generation_runs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "content_id" UUID,
    "source_version_id" UUID,
    "task_type" "AiGenerationTaskType" NOT NULL,
    "status" "AiGenerationStatus" NOT NULL,
    "model_name" TEXT NOT NULL,
    "language" TEXT,
    "tone" TEXT,
    "target_length" TEXT,
    "target_platform" "Platform",
    "prompt_summary" TEXT,
    "input_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "output_snapshot" JSONB,
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "duration_ms" INTEGER,
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_generation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_generation_runs_user_id_created_at_idx" ON "ai_generation_runs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_generation_runs_user_id_task_type_status_created_at_idx" ON "ai_generation_runs"("user_id", "task_type", "status", "created_at");

-- CreateIndex
CREATE INDEX "ai_generation_runs_content_id_created_at_idx" ON "ai_generation_runs"("content_id", "created_at");

-- CreateIndex
CREATE INDEX "contents_title_trgm_idx" ON "contents" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "conversations_customer_name_trgm_idx" ON "conversations" USING GIN ("customer_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "knowledge_sources_title_trgm_idx" ON "knowledge_sources" USING GIN ("title" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "ai_generation_runs" ADD CONSTRAINT "ai_generation_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generation_runs" ADD CONSTRAINT "ai_generation_runs_content_id_user_id_fkey" FOREIGN KEY ("content_id", "user_id") REFERENCES "contents"("id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ai_generation_runs" ADD CONSTRAINT "ai_generation_runs_source_version_id_content_id_fkey" FOREIGN KEY ("source_version_id", "content_id") REFERENCES "content_versions"("id", "content_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- CheckConstraints
ALTER TABLE "ai_generation_runs"
ADD CONSTRAINT "ai_generation_runs_source_requires_content_check"
CHECK ("source_version_id" IS NULL OR "content_id" IS NOT NULL);

ALTER TABLE "ai_generation_runs"
ADD CONSTRAINT "ai_generation_runs_metrics_non_negative_check"
CHECK (
  ("prompt_tokens" IS NULL OR "prompt_tokens" >= 0)
  AND ("completion_tokens" IS NULL OR "completion_tokens" >= 0)
  AND ("duration_ms" IS NULL OR "duration_ms" >= 0)
);

ALTER TABLE "ai_generation_runs"
ADD CONSTRAINT "ai_generation_runs_status_error_check"
CHECK ("status" <> 'FAILED' OR "error_message" IS NOT NULL);
