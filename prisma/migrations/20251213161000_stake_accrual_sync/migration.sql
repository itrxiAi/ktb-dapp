-- AlterTable
ALTER TABLE "stake_order"
ADD COLUMN "accrual_synced_total" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN "accrual_synced_period" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "accrual_synced_at" TIMESTAMP(3),
ADD COLUMN "accrual_finalized" BOOLEAN NOT NULL DEFAULT false;
