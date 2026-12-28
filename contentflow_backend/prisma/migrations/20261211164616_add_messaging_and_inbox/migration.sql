-- CreateEnum
CREATE TYPE "MessagingPlatform" AS ENUM ('WHATSAPP', 'MESSENGER');

-- CreateEnum
CREATE TYPE "OutOfScopePolicy" AS ENUM ('FALLBACK', 'HANDOVER', 'IGNORE');

-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('AI_HANDLED', 'HUMAN_HANDLED', 'PENDING_APPROVAL', 'ESCALATED');

-- CreateEnum
CREATE TYPE "MessageSender" AS ENUM ('CUSTOMER', 'AI', 'HUMAN');

-- CreateEnum
CREATE TYPE "MessageDeliveryStatus" AS ENUM ('RECEIVED', 'DRAFT_PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "messaging_channels" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "MessagingPlatform" NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
    "is_automation_enabled" BOOLEAN NOT NULL DEFAULT false,
    "reply_mode" "AiReplyMode" NOT NULL DEFAULT 'MANUAL',
    "display_name" TEXT NOT NULL,
    "phone_number" TEXT,
    "external_account_id" TEXT NOT NULL,
    "encrypted_access_token" TEXT,
    "encrypted_verify_token" TEXT,
    "token_expires_at" TIMESTAMPTZ(3),
    "welcome_message" TEXT,
    "fallback_message" TEXT,
    "handover_enabled" BOOLEAN NOT NULL DEFAULT true,
    "handover_keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confidence_threshold" DOUBLE PRECISION NOT NULL DEFAULT 0.75,
    "business_hours_enabled" BOOLEAN NOT NULL DEFAULT false,
    "business_hours_timezone" TEXT NOT NULL DEFAULT 'UTC',
    "business_hours_start" TEXT,
    "business_hours_end" TEXT,
    "out_of_hours_message" TEXT,
    "out_of_scope_policy" "OutOfScopePolicy" NOT NULL DEFAULT 'FALLBACK',
    "received_count" INTEGER NOT NULL DEFAULT 0,
    "ai_replies_count" INTEGER NOT NULL DEFAULT 0,
    "human_replies_count" INTEGER NOT NULL DEFAULT 0,
    "connected_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "messaging_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "channel" "MessagingPlatform" NOT NULL,
    "external_customer_id" TEXT NOT NULL,
    "customer_name" TEXT NOT NULL,
    "customer_location" TEXT,
    "customer_avatar_url" TEXT,
    "status" "ConversationStatus" NOT NULL DEFAULT 'AI_HANDLED',
    "is_automation_paused" BOOLEAN NOT NULL DEFAULT false,
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "total_conversations_count" INTEGER NOT NULL DEFAULT 1,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "internal_note" TEXT,
    "first_contact_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" TIMESTAMPTZ(3),
    "last_customer_message_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "sender" "MessageSender" NOT NULL,
    "delivery_status" "MessageDeliveryStatus" NOT NULL DEFAULT 'RECEIVED',
    "reply_mode_used" "AiReplyMode",
    "body_text" TEXT NOT NULL,
    "external_message_id" TEXT,
    "confidence_score" DOUBLE PRECISION,
    "retrieved_sources" JSONB,
    "is_edited" BOOLEAN NOT NULL DEFAULT false,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "approved_at" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3),
    "error_message" TEXT,
    "raw_payload" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "messaging_channels_user_id_channel_status_idx" ON "messaging_channels"("user_id", "channel", "status");

-- CreateIndex
CREATE UNIQUE INDEX "messaging_channels_user_id_channel_external_account_id_key" ON "messaging_channels"("user_id", "channel", "external_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "messaging_channels_id_user_id_key" ON "messaging_channels"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "messaging_channels_id_user_id_channel_key" ON "messaging_channels"("id", "user_id", "channel");

-- CreateIndex
CREATE INDEX "conversations_user_id_status_last_message_at_idx" ON "conversations"("user_id", "status", "last_message_at");

-- CreateIndex
CREATE INDEX "conversations_user_id_channel_unread_count_last_message_at_idx" ON "conversations"("user_id", "channel", "unread_count", "last_message_at");

-- CreateIndex
CREATE INDEX "conversations_user_id_is_automation_paused_last_message_at_idx" ON "conversations"("user_id", "is_automation_paused", "last_message_at");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_channel_id_external_customer_id_key" ON "conversations"("channel_id", "external_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_id_user_id_key" ON "conversations"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_id_channel_id_user_id_key" ON "conversations"("id", "channel_id", "user_id");

-- CreateIndex
CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "messages_user_id_delivery_status_created_at_idx" ON "messages"("user_id", "delivery_status", "created_at");

-- CreateIndex
CREATE INDEX "messages_user_id_sender_created_at_idx" ON "messages"("user_id", "sender", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "messages_channel_id_external_message_id_key" ON "messages"("channel_id", "external_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_id_user_id_key" ON "messages"("id", "user_id");

-- AddForeignKey
ALTER TABLE "messaging_channels" ADD CONSTRAINT "messaging_channels_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_channel_id_user_id_channel_fkey" FOREIGN KEY ("channel_id", "user_id", "channel") REFERENCES "messaging_channels"("id", "user_id", "channel") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_channel_id_user_id_fkey" FOREIGN KEY ("conversation_id", "channel_id", "user_id") REFERENCES "conversations"("id", "channel_id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_channel_id_user_id_fkey" FOREIGN KEY ("channel_id", "user_id") REFERENCES "messaging_channels"("id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- CheckConstraints
ALTER TABLE "messaging_channels"
ADD CONSTRAINT "messaging_channels_encrypted_access_token_format_check"
CHECK ("encrypted_access_token" IS NULL OR "encrypted_access_token" ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$');

ALTER TABLE "messaging_channels"
ADD CONSTRAINT "messaging_channels_encrypted_verify_token_format_check"
CHECK ("encrypted_verify_token" IS NULL OR "encrypted_verify_token" ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$');

ALTER TABLE "messaging_channels"
ADD CONSTRAINT "messaging_channels_confidence_threshold_check"
CHECK ("confidence_threshold" >= 0.0 AND "confidence_threshold" <= 1.0);

ALTER TABLE "messaging_channels"
ADD CONSTRAINT "messaging_channels_counters_non_negative_check"
CHECK ("received_count" >= 0 AND "ai_replies_count" >= 0 AND "human_replies_count" >= 0);

ALTER TABLE "messaging_channels"
ADD CONSTRAINT "messaging_channels_business_hours_check"
CHECK (
  ("business_hours_start" IS NULL OR "business_hours_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND
  ("business_hours_end" IS NULL OR "business_hours_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND
  (NOT "business_hours_enabled" OR ("business_hours_start" IS NOT NULL AND "business_hours_end" IS NOT NULL))
);

ALTER TABLE "conversations"
ADD CONSTRAINT "conversations_counts_non_negative_check"
CHECK ("unread_count" >= 0 AND "total_conversations_count" >= 1);

ALTER TABLE "messages"
ADD CONSTRAINT "messages_confidence_score_check"
CHECK ("confidence_score" IS NULL OR ("confidence_score" >= 0.0 AND "confidence_score" <= 1.0));

ALTER TABLE "messages"
ADD CONSTRAINT "messages_sender_status_check"
CHECK (
  (
    ("sender" = 'CUSTOMER' AND "delivery_status" = 'RECEIVED' AND "is_approved" = false)
    OR
    ("sender" IN ('AI', 'HUMAN') AND "delivery_status" <> 'RECEIVED')
  )
  AND
  ("delivery_status" <> 'DRAFT_PENDING' OR "sender" = 'AI')
  AND
  ("is_approved" = false OR ("approved_at" IS NOT NULL AND "sender" IN ('AI', 'HUMAN')))
);

ALTER TABLE "messages"
ADD CONSTRAINT "messages_sent_at_consistency_check"
CHECK ("delivery_status" <> 'SENT' OR "sent_at" IS NOT NULL);
