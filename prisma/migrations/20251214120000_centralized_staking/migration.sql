-- Centralized staking: principal release tracking on stake_order, dedupe safety on
-- block_reward, and a new reward source for turbo-claimed stake rewards.

-- AlterEnum
ALTER TYPE "RewardType" ADD VALUE 'STAKE_REWARD';

-- AlterTable
ALTER TABLE "stake_order"
ADD COLUMN "initial_amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN "redeemed_amount" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- Backfill legacy rows: current remaining principal becomes the release base.
UPDATE "stake_order" SET "initial_amount" = "amount" WHERE "initial_amount" = 0;

-- block_reward period uniqueness: one ledger row per order per 6h period.
DROP INDEX "block_reward_chain_order_id_period_index_idx";
CREATE UNIQUE INDEX "block_reward_chain_order_id_period_index_key" ON "block_reward"("chain_order_id", "period_index");

-- Schema drift fix: the old composite (user_address, claimed) index was dropped together
-- with the claimed column; the schema-declared user_address index was never created.
CREATE INDEX "block_reward_user_address_idx" ON "block_reward"("user_address");
