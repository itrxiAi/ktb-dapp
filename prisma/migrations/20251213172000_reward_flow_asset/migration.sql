-- AlterTable
ALTER TABLE "reward_flow" ADD COLUMN "asset" "TokenType";

-- Backfill asset units for existing rows
UPDATE "reward_flow" SET "asset" = 'USDT' WHERE "source_type" = 'NODE_DIVIDEND';
UPDATE "reward_flow" SET "asset" = 'KTB' WHERE "asset" IS NULL;
ALTER TABLE "reward_flow" ALTER COLUMN "asset" SET NOT NULL;

-- block_reward is now a daily accrual ledger, not a claim ledger; claim totals are mirrored on stake_order.claimed_reward.
ALTER TABLE "block_reward" DROP COLUMN "claimed";
