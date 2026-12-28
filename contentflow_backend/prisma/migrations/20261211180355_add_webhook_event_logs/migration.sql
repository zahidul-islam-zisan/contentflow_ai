-- CreateEnum
CREATE TYPE "WebhookEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED');

-- CreateTable
CREATE TABLE "webhook_event_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "channel_id" UUID,
    "platform" "MessagingPlatform" NOT NULL,
    "external_event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "status" "WebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "payload" JSONB NOT NULL,
    "error_message" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),

    CONSTRAINT "webhook_event_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "webhook_event_logs_user_id_platform_status_received_at_idx" ON "webhook_event_logs"("user_id", "platform", "status", "received_at");

-- CreateIndex
CREATE INDEX "webhook_event_logs_channel_id_received_at_idx" ON "webhook_event_logs"("channel_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_event_logs_platform_external_event_id_key" ON "webhook_event_logs"("platform", "external_event_id");

-- AddForeignKey
ALTER TABLE "webhook_event_logs" ADD CONSTRAINT "webhook_event_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_event_logs" ADD CONSTRAINT "webhook_event_logs_channel_id_user_id_platform_fkey" FOREIGN KEY ("channel_id", "user_id", "platform") REFERENCES "messaging_channels"("id", "user_id", "channel") ON DELETE CASCADE ON UPDATE NO ACTION;

-- CheckConstraints
ALTER TABLE "webhook_event_logs"
ADD CONSTRAINT "webhook_event_logs_channel_requires_user_check"
CHECK ("channel_id" IS NULL OR "user_id" IS NOT NULL);

ALTER TABLE "webhook_event_logs"
ADD CONSTRAINT "webhook_event_logs_status_timestamps_check"
CHECK (
  ("status" <> 'FAILED' OR ("error_message" IS NOT NULL AND length(btrim("error_message")) > 0))
  AND
  ("status" = 'RECEIVED' OR "processed_at" IS NOT NULL)
);

ALTER TABLE "webhook_event_logs"
ADD CONSTRAINT "webhook_event_logs_non_empty_identifiers_check"
CHECK (length(btrim("external_event_id")) > 0 AND length(btrim("event_type")) > 0);

-- Reject empty/whitespace error_message on failed AI generation runs as well
ALTER TABLE "ai_generation_runs"
DROP CONSTRAINT "ai_generation_runs_status_error_check";

ALTER TABLE "ai_generation_runs"
ADD CONSTRAINT "ai_generation_runs_status_error_check"
CHECK ("status" <> 'FAILED' OR ("error_message" IS NOT NULL AND length(btrim("error_message")) > 0));
