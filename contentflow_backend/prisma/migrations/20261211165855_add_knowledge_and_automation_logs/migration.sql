-- CreateEnum
CREATE TYPE "KnowledgeCategory" AS ENUM ('BUSINESS_INFO', 'PRODUCT_SERVICE', 'FAQ', 'PRICING', 'DOCUMENT', 'MANUAL_TEXT', 'WEBSITE_URL');

-- CreateEnum
CREATE TYPE "KnowledgeIndexStatus" AS ENUM ('PENDING', 'PROCESSING', 'INDEXED', 'FAILED');

-- CreateEnum
CREATE TYPE "AutomationLogStatus" AS ENUM ('AUTO_REPLIED', 'PENDING_APPROVAL', 'HUMAN_REPLIED', 'ESCALATED', 'FAILED');

-- CreateTable
CREATE TABLE "knowledge_sources" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "category" "KnowledgeCategory" NOT NULL,
    "title" TEXT NOT NULL,
    "content_text" TEXT NOT NULL,
    "indexing_status" "KnowledgeIndexStatus" NOT NULL DEFAULT 'PENDING',
    "source_url" TEXT,
    "file_name" TEXT,
    "file_type" TEXT,
    "file_size_bytes" INTEGER,
    "storage_key" TEXT,
    "metadata" JSONB,
    "chunks_count" INTEGER NOT NULL DEFAULT 0,
    "indexed_at" TIMESTAMPTZ(3),
    "error_message" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "knowledge_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "chunk_text" TEXT NOT NULL,
    "token_count" INTEGER NOT NULL DEFAULT 0,
    "embedding" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[],
    "embedding_dimensions" INTEGER,
    "embedding_model" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "automation_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "incoming_message_id" UUID,
    "reply_message_id" UUID,
    "channel" "MessagingPlatform" NOT NULL,
    "customer_name" TEXT NOT NULL,
    "incoming_text" TEXT NOT NULL,
    "generated_reply_text" TEXT,
    "mode_used" "AiReplyMode" NOT NULL,
    "status" "AutomationLogStatus" NOT NULL,
    "confidence_score" DOUBLE PRECISION,
    "retrieved_sources" JSONB NOT NULL DEFAULT '[]',
    "response_time_ms" INTEGER,
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "automation_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "knowledge_sources_user_id_category_indexing_status_idx" ON "knowledge_sources"("user_id", "category", "indexing_status");

-- CreateIndex
CREATE INDEX "knowledge_sources_user_id_is_active_updated_at_idx" ON "knowledge_sources"("user_id", "is_active", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_sources_id_user_id_key" ON "knowledge_sources"("id", "user_id");

-- CreateIndex
CREATE INDEX "knowledge_chunks_user_id_source_id_idx" ON "knowledge_chunks"("user_id", "source_id");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_chunks_source_id_chunk_index_key" ON "knowledge_chunks"("source_id", "chunk_index");

-- CreateIndex
CREATE INDEX "automation_logs_user_id_created_at_idx" ON "automation_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "automation_logs_user_id_status_created_at_idx" ON "automation_logs"("user_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "automation_logs_user_id_channel_status_created_at_idx" ON "automation_logs"("user_id", "channel", "status", "created_at");

-- CreateIndex
CREATE INDEX "automation_logs_conversation_id_created_at_idx" ON "automation_logs"("conversation_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "messages_id_conversation_id_user_id_key" ON "messages"("id", "conversation_id", "user_id");

-- AddForeignKey
ALTER TABLE "knowledge_sources" ADD CONSTRAINT "knowledge_sources_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_source_id_user_id_fkey" FOREIGN KEY ("source_id", "user_id") REFERENCES "knowledge_sources"("id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_channel_id_user_id_channel_fkey" FOREIGN KEY ("channel_id", "user_id", "channel") REFERENCES "messaging_channels"("id", "user_id", "channel") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_conversation_id_channel_id_user_id_fkey" FOREIGN KEY ("conversation_id", "channel_id", "user_id") REFERENCES "conversations"("id", "channel_id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_incoming_message_id_conversation_id_user_i_fkey" FOREIGN KEY ("incoming_message_id", "conversation_id", "user_id") REFERENCES "messages"("id", "conversation_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "automation_logs" ADD CONSTRAINT "automation_logs_reply_message_id_conversation_id_user_id_fkey" FOREIGN KEY ("reply_message_id", "conversation_id", "user_id") REFERENCES "messages"("id", "conversation_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- CheckConstraints
ALTER TABLE "knowledge_sources"
ADD CONSTRAINT "knowledge_sources_file_size_non_negative_check"
CHECK ("file_size_bytes" IS NULL OR "file_size_bytes" >= 0);

ALTER TABLE "knowledge_sources"
ADD CONSTRAINT "knowledge_sources_chunks_count_non_negative_check"
CHECK ("chunks_count" >= 0);

ALTER TABLE "knowledge_sources"
ADD CONSTRAINT "knowledge_sources_status_and_category_check"
CHECK (
  ("indexing_status" <> 'INDEXED' OR ("indexed_at" IS NOT NULL AND "chunks_count" >= 1))
  AND
  ("category" <> 'WEBSITE_URL' OR "source_url" IS NOT NULL)
  AND
  ("category" <> 'DOCUMENT' OR ("file_name" IS NOT NULL AND "file_type" IS NOT NULL))
);

ALTER TABLE "knowledge_chunks"
ADD CONSTRAINT "knowledge_chunks_index_and_tokens_check"
CHECK ("chunk_index" >= 0 AND "token_count" >= 0);

ALTER TABLE "knowledge_chunks"
ADD CONSTRAINT "knowledge_chunks_embedding_dimensions_check"
CHECK (
  ("embedding" = ARRAY[]::DOUBLE PRECISION[] AND "embedding_dimensions" IS NULL)
  OR
  ("embedding_dimensions" IS NOT NULL AND "embedding_dimensions" > 0 AND array_length("embedding", 1) = "embedding_dimensions")
);

ALTER TABLE "automation_logs"
ADD CONSTRAINT "automation_logs_confidence_score_check"
CHECK ("confidence_score" IS NULL OR ("confidence_score" >= 0.0 AND "confidence_score" <= 1.0));

ALTER TABLE "automation_logs"
ADD CONSTRAINT "automation_logs_response_time_non_negative_check"
CHECK ("response_time_ms" IS NULL OR "response_time_ms" >= 0);

ALTER TABLE "automation_logs"
ADD CONSTRAINT "automation_logs_messages_distinct_check"
CHECK ("incoming_message_id" IS NULL OR "reply_message_id" IS NULL OR "incoming_message_id" <> "reply_message_id");
