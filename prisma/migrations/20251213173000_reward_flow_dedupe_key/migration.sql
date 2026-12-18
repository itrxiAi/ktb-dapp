-- Add deterministic idempotency keys for off-chain reward credits.
-- Nullable so pre-existing rows do not need backfill; PostgreSQL permits multiple NULLs.
ALTER TABLE "reward_flow" ADD COLUMN "dedupe_key" TEXT;
CREATE UNIQUE INDEX "reward_flow_dedupe_key_key" ON "reward_flow"("dedupe_key");
