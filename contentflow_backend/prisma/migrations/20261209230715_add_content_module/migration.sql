-- CreateEnum
CREATE TYPE "ContentType" AS ENUM ('ARTICLE', 'SOCIAL_POST');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'READY', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('FACEBOOK', 'LINKEDIN', 'INSTAGRAM', 'WEBSITE', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "VariantStatus" AS ENUM ('DRAFT', 'READY', 'OUTDATED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT');

-- CreateTable
CREATE TABLE "contents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "current_version_id" UUID,
    "title" TEXT NOT NULL,
    "slug" TEXT,
    "category" TEXT,
    "description" TEXT,
    "content_type" "ContentType" NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_versions" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT,
    "category" TEXT,
    "description" TEXT,
    "content_type" "ContentType" NOT NULL,
    "body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_variants" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "source_version_id" UUID NOT NULL,
    "platform" "Platform" NOT NULL,
    "status" "VariantStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT,
    "caption" TEXT,
    "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "content_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "storage_key" TEXT,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "media_type" "MediaType" NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "alt_text" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_media" (
    "id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "content_id" UUID,
    "variant_id" UUID,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contents_current_version_id_key" ON "contents"("current_version_id");

-- CreateIndex
CREATE INDEX "contents_user_id_status_content_type_idx" ON "contents"("user_id", "status", "content_type");

-- CreateIndex
CREATE INDEX "contents_user_id_created_at_idx" ON "contents"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "contents_user_id_slug_key" ON "contents"("user_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "contents_current_version_id_id_key" ON "contents"("current_version_id", "id");

-- CreateIndex
CREATE INDEX "content_versions_content_id_created_at_idx" ON "content_versions"("content_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "content_versions_content_id_version_number_key" ON "content_versions"("content_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "content_versions_id_content_id_key" ON "content_versions"("id", "content_id");

-- CreateIndex
CREATE INDEX "content_variants_content_id_source_version_id_platform_idx" ON "content_variants"("content_id", "source_version_id", "platform");

-- CreateIndex
CREATE INDEX "content_variants_content_id_status_idx" ON "content_variants"("content_id", "status");

-- CreateIndex
CREATE INDEX "media_assets_user_id_media_type_idx" ON "media_assets"("user_id", "media_type");

-- CreateIndex
CREATE INDEX "media_assets_user_id_created_at_idx" ON "media_assets"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "content_media_content_id_position_idx" ON "content_media"("content_id", "position");

-- CreateIndex
CREATE INDEX "content_media_variant_id_position_idx" ON "content_media"("variant_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "content_media_media_asset_id_content_id_key" ON "content_media"("media_asset_id", "content_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_media_media_asset_id_variant_id_key" ON "content_media"("media_asset_id", "variant_id");

-- AddForeignKey
ALTER TABLE "contents" ADD CONSTRAINT "contents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contents" ADD CONSTRAINT "contents_current_version_id_id_fkey" FOREIGN KEY ("current_version_id", "id") REFERENCES "content_versions"("id", "content_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_variants" ADD CONSTRAINT "content_variants_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_variants" ADD CONSTRAINT "content_variants_source_version_id_content_id_fkey" FOREIGN KEY ("source_version_id", "content_id") REFERENCES "content_versions"("id", "content_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_media" ADD CONSTRAINT "content_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_media" ADD CONSTRAINT "content_media_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_media" ADD CONSTRAINT "content_media_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "content_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enforce unique non-archived variant per (content_id, source_version_id, platform) while preserving archived historical records
CREATE UNIQUE INDEX "content_variants_active_unique_idx" ON "content_variants"("content_id", "source_version_id", "platform") WHERE "status" <> 'ARCHIVED';

-- Enforce that ContentMedia points to exactly one target: either content_id OR variant_id (never both or neither)
ALTER TABLE "content_media" ADD CONSTRAINT "content_media_exactly_one_target_check" CHECK ((("content_id" IS NOT NULL)::int + ("variant_id" IS NOT NULL)::int) = 1);
