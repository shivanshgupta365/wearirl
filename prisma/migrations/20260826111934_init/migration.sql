-- CreateEnum
CREATE TYPE "ProductSource" AS ENUM ('DEMO', 'GOOGLE', 'PINTEREST', 'MERCHANT', 'OTHER');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('READY', 'ANALYZING', 'NEEDS_BETTER_IMAGE', 'UNSUPPORTED_CATEGORY', 'NORMALIZATION_UNAVAILABLE');

-- CreateEnum
CREATE TYPE "BrandStatus" AS ENUM ('ACTIVE', 'PENDING', 'IGNORED');

-- CreateEnum
CREATE TYPE "BrandCandidateStatus" AS ENUM ('PENDING', 'MERGED', 'IGNORED');

-- CreateEnum
CREATE TYPE "IntentAction" AS ENUM ('MENTION', 'SEARCH', 'IMPORT', 'STACK', 'TRY_ON', 'SAVE', 'SHARE', 'SHOP_CLICK');

-- CreateEnum
CREATE TYPE "IntentChannel" AS ENUM ('MANUAL', 'VOICE', 'GESTURE', 'EXTENSION');

-- CreateEnum
CREATE TYPE "IntentLanguage" AS ENUM ('EN_IN', 'HI_IN', 'KN_IN');

-- CreateTable
CREATE TABLE "assets" (
    "sha256" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "normalizedUrl" TEXT,
    "contentType" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "hasAlpha" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("sha256")
);

-- CreateTable
CREATE TABLE "item_analysis" (
    "assetSha256" TEXT NOT NULL,
    "analysis" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_analysis_pkey" PRIMARY KEY ("assetSha256")
);

-- CreateTable
CREATE TABLE "ai_spend" (
    "day" DATE NOT NULL,
    "usdMicros" BIGINT NOT NULL DEFAULT 0,
    "calls" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_spend_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "merchants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accent" TEXT,
    "logoUrl" TEXT,
    "apiKeyHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "BrandStatus" NOT NULL DEFAULT 'PENDING',
    "domains" TEXT[],
    "logoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brand_aliases" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brand_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brand_candidates" (
    "id" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "sourceDomain" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL,
    "occurrences" INTEGER NOT NULL DEFAULT 1,
    "status" "BrandCandidateStatus" NOT NULL DEFAULT 'PENDING',
    "resolvedBrandId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brand_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT,
    "brandId" TEXT,
    "sku" TEXT,
    "title" TEXT NOT NULL,
    "category" TEXT,
    "priceCents" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "productUrl" TEXT NOT NULL,
    "source" "ProductSource" NOT NULL DEFAULT 'OTHER',
    "sourceDomain" TEXT,
    "sourcePageUrl" TEXT,
    "metadata" JSONB,
    "importStatus" "ImportStatus" NOT NULL DEFAULT 'ANALYZING',
    "assetSha256" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "looks" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "state" JSONB NOT NULL,
    "captureUrl" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "looks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "look_items" (
    "id" TEXT NOT NULL,
    "lookId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "productId" TEXT,
    "assetSha256" TEXT,

    CONSTRAINT "look_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intent_events" (
    "id" BIGSERIAL NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "productId" TEXT,
    "action" "IntentAction" NOT NULL,
    "channel" "IntentChannel" NOT NULL,
    "language" "IntentLanguage" NOT NULL,
    "category" TEXT,
    "sourceDomain" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL,
    "score" INTEGER NOT NULL,
    "scoringVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intent_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intent_daily_aggregates" (
    "day" DATE NOT NULL,
    "brandId" TEXT NOT NULL,
    "action" "IntentAction" NOT NULL,
    "channel" "IntentChannel" NOT NULL,
    "language" "IntentLanguage" NOT NULL,
    "events" INTEGER NOT NULL DEFAULT 0,
    "qualifiedScore" INTEGER NOT NULL DEFAULT 0,
    "distinctSessions" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "intent_daily_aggregates_pkey" PRIMARY KEY ("day","brandId","action","channel","language")
);

-- CreateTable
CREATE TABLE "events" (
    "id" BIGSERIAL NOT NULL,
    "sessionId" TEXT NOT NULL,
    "merchantId" TEXT,
    "name" TEXT NOT NULL,
    "props" JSONB,
    "ts" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchants_apiKeyHash_key" ON "merchants"("apiKeyHash");

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "brands"("slug");

-- CreateIndex
CREATE INDEX "brands_status_name_idx" ON "brands"("status", "name");

-- CreateIndex
CREATE UNIQUE INDEX "brand_aliases_normalized_key" ON "brand_aliases"("normalized");

-- CreateIndex
CREATE INDEX "brand_aliases_brandId_idx" ON "brand_aliases"("brandId");

-- CreateIndex
CREATE UNIQUE INDEX "brand_candidates_normalizedName_key" ON "brand_candidates"("normalizedName");

-- CreateIndex
CREATE INDEX "brand_candidates_status_occurrences_idx" ON "brand_candidates"("status", "occurrences");

-- CreateIndex
CREATE INDEX "products_assetSha256_idx" ON "products"("assetSha256");

-- CreateIndex
CREATE INDEX "products_brandId_createdAt_idx" ON "products"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "products_sourceDomain_idx" ON "products"("sourceDomain");

-- CreateIndex
CREATE UNIQUE INDEX "products_merchantId_sku_key" ON "products"("merchantId", "sku");

-- CreateIndex
CREATE INDEX "looks_isPublic_createdAt_idx" ON "looks"("isPublic", "createdAt");

-- CreateIndex
CREATE INDEX "look_items_lookId_idx" ON "look_items"("lookId");

-- CreateIndex
CREATE UNIQUE INDEX "intent_events_dedupeKey_key" ON "intent_events"("dedupeKey");

-- CreateIndex
CREATE INDEX "intent_events_occurredAt_idx" ON "intent_events"("occurredAt");

-- CreateIndex
CREATE INDEX "intent_events_brandId_occurredAt_idx" ON "intent_events"("brandId", "occurredAt");

-- CreateIndex
CREATE INDEX "intent_events_action_occurredAt_idx" ON "intent_events"("action", "occurredAt");

-- CreateIndex
CREATE INDEX "intent_events_sessionHash_occurredAt_idx" ON "intent_events"("sessionHash", "occurredAt");

-- CreateIndex
CREATE INDEX "intent_daily_aggregates_brandId_day_idx" ON "intent_daily_aggregates"("brandId", "day");

-- CreateIndex
CREATE INDEX "events_name_ts_idx" ON "events"("name", "ts");

-- CreateIndex
CREATE INDEX "events_sessionId_idx" ON "events"("sessionId");

-- AddForeignKey
ALTER TABLE "item_analysis" ADD CONSTRAINT "item_analysis_assetSha256_fkey" FOREIGN KEY ("assetSha256") REFERENCES "assets"("sha256") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_aliases" ADD CONSTRAINT "brand_aliases_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brand_candidates" ADD CONSTRAINT "brand_candidates_resolvedBrandId_fkey" FOREIGN KEY ("resolvedBrandId") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_assetSha256_fkey" FOREIGN KEY ("assetSha256") REFERENCES "assets"("sha256") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "look_items" ADD CONSTRAINT "look_items_lookId_fkey" FOREIGN KEY ("lookId") REFERENCES "looks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "look_items" ADD CONSTRAINT "look_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intent_events" ADD CONSTRAINT "intent_events_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intent_events" ADD CONSTRAINT "intent_events_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intent_daily_aggregates" ADD CONSTRAINT "intent_daily_aggregates_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brands"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
