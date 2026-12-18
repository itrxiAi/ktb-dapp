-- KTB reset migration.
-- The project explicitly does not preserve legacy data. This migration
-- drops legacy application tables/enums while preserving Prisma's migration ledger,
-- then creates the KTB schema from scratch.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  LOOP
    EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', r.tablename);
  END LOOP;

  FOR r IN
    SELECT t.typname
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype = 'e'
  LOOP
    EXECUTE format('DROP TYPE IF EXISTS public.%I CASCADE', r.typname);
  END LOOP;
END $$;

-- CreateEnum
CREATE TYPE "TxFlowType" AS ENUM ('IN', 'OUT', 'ADJUSTMENT', 'NODE_RELEASE', 'GENERATION_REWARD', 'TEAM_REWARD', 'NODE_DIVIDEND');

-- CreateEnum
CREATE TYPE "TxFlowStatus" AS ENUM ('PENDING', 'CONFIRMED', 'FAILED', 'ABORT', 'AUDITING', 'REFUSED');

-- CreateEnum
CREATE TYPE "TokenType" AS ENUM ('USDT', 'KTB');

-- CreateEnum
CREATE TYPE "StakeType" AS ENUM ('FLEXIBLE', 'FIXED_180', 'FIXED_360');

-- CreateEnum
CREATE TYPE "StakeStatus" AS ENUM ('ACTIVE', 'REDEEMING', 'CLOSED');

-- CreateEnum
CREATE TYPE "RewardType" AS ENUM ('GENERATION', 'TEAM', 'NODE_DIVIDEND');

-- CreateEnum
CREATE TYPE "TimeInterval" AS ENUM ('FIVE_MIN', 'FIFTEEN_MIN', 'THIRTY_MIN', 'ONE_HOUR', 'ONE_DAY', 'ONE_WEEK');

-- CreateTable
CREATE TABLE "user_info" (
    "id" SERIAL NOT NULL,
    "address" TEXT NOT NULL,
    "superior" TEXT,
    "path" TEXT,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "team_level" INTEGER NOT NULL DEFAULT 0,
    "referral_code" TEXT,
    "is_valid" BOOLEAN NOT NULL DEFAULT false,
    "nonce" TEXT,
    "blacklist" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_info_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_balance" (
    "address" TEXT NOT NULL,
    "usdt_points" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "token_points" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "token_locked_points" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "token_staked_points" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "stake_reward_cap" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "stake_dynamic_reward_cap" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_balance_pkey" PRIMARY KEY ("address")
);

-- CreateTable
CREATE TABLE "tx_flow" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "to_address" TEXT NOT NULL DEFAULT '',
    "amount" DECIMAL(65,30) NOT NULL,
    "type" "TxFlowType" NOT NULL,
    "token_type" "TokenType" NOT NULL,
    "tx_hash" TEXT,
    "status" "TxFlowStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "executed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tx_flow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction" (
    "id" SERIAL NOT NULL,
    "tx_hash" TEXT,
    "from_address" TEXT NOT NULL,
    "to_address" TEXT NOT NULL,
    "type" "TxFlowType" NOT NULL,
    "token_type" "TokenType" NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "amount_fee" DECIMAL(65,30),
    "tx_fee" DECIMAL(65,30),
    "status" "TxFlowStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_process" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedule_process_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "config" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "config_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "proclaim" (
    "id" SERIAL NOT NULL,
    "index" INTEGER NOT NULL,
    "locale" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "picture" TEXT NOT NULL DEFAULT '',
    "display" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proclaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chain_event" (
    "id" SERIAL NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "log_index" INTEGER NOT NULL,
    "block_number" INTEGER NOT NULL,
    "contract" TEXT NOT NULL,
    "event_name" TEXT NOT NULL,
    "user_address" TEXT,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chain_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stake_order" (
    "id" SERIAL NOT NULL,
    "chain_order_id" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "stake_type" "StakeType" NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "start_at" TIMESTAMP(3) NOT NULL,
    "end_at" TIMESTAMP(3),
    "status" "StakeStatus" NOT NULL,
    "total_reward" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "claimed_reward" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stake_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "block_reward" (
    "id" SERIAL NOT NULL,
    "chain_order_id" TEXT NOT NULL,
    "user_address" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "block_number" INTEGER NOT NULL,
    "period_index" INTEGER NOT NULL,
    "claimed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "block_reward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "node_subscription" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "chain_order_id" TEXT,
    "phase" INTEGER NOT NULL,
    "period_days" INTEGER NOT NULL,
    "discount" DECIMAL(65,30) NOT NULL,
    "invest_usdt" DECIMAL(65,30) NOT NULL,
    "total_value_usdt" DECIMAL(65,30) NOT NULL,
    "daily_release" DECIMAL(65,30) NOT NULL,
    "released_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "claimed_token" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "start_at" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RELEASING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "node_subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "genesis_node" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "accumulated" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "qualified" BOOLEAN NOT NULL DEFAULT false,
    "rank" INTEGER,
    "dividend_total" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "genesis_node_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "performance_snapshot" (
    "id" SERIAL NOT NULL,
    "address" TEXT NOT NULL,
    "self_stake_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "self_node_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "self_holding_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "team_holding_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "direct_holding_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "team_claimed_usdt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "team_size" INTEGER NOT NULL DEFAULT 0,
    "direct_count" INTEGER NOT NULL DEFAULT 0,
    "team_level" INTEGER NOT NULL DEFAULT 0,
    "token_price" DECIMAL(65,30) NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "day" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "performance_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reward_flow" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "from_address" TEXT NOT NULL,
    "source_type" "RewardType" NOT NULL,
    "generation" INTEGER,
    "amount" DECIMAL(65,30) NOT NULL,
    "amount_usdt" DECIMAL(65,30) NOT NULL,
    "tx_hash" TEXT,
    "status" "TxFlowStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reward_flow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "node_release_log" (
    "id" SERIAL NOT NULL,
    "subscription_id" INTEGER NOT NULL,
    "release_usdt" DECIMAL(65,30) NOT NULL,
    "token_price" DECIMAL(65,30) NOT NULL,
    "release_token" DECIMAL(65,30) NOT NULL,
    "executed_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "node_release_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "token_price_candle" (
    "id" SERIAL NOT NULL,
    "interval" "TimeInterval" NOT NULL,
    "open_price" DECIMAL(65,30) NOT NULL,
    "close_price" DECIMAL(65,30) NOT NULL,
    "high_price" DECIMAL(65,30) NOT NULL,
    "low_price" DECIMAL(65,30) NOT NULL,
    "volume" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "token_price_candle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_info_address_key" ON "user_info"("address");

-- CreateIndex
CREATE UNIQUE INDEX "user_info_referral_code_key" ON "user_info"("referral_code");

-- CreateIndex
CREATE INDEX "user_info_superior_idx" ON "user_info"("superior");

-- CreateIndex
CREATE INDEX "user_info_path_idx" ON "user_info"("path");

-- CreateIndex
CREATE INDEX "user_info_team_level_idx" ON "user_info"("team_level");

-- CreateIndex
CREATE INDEX "user_info_is_valid_idx" ON "user_info"("is_valid");

-- CreateIndex
CREATE INDEX "tx_flow_user_address_idx" ON "tx_flow"("user_address");

-- CreateIndex
CREATE INDEX "tx_flow_type_idx" ON "tx_flow"("type");

-- CreateIndex
CREATE INDEX "tx_flow_status_idx" ON "tx_flow"("status");

-- CreateIndex
CREATE INDEX "transaction_from_address_type_status_idx" ON "transaction"("from_address", "type", "status");

-- CreateIndex
CREATE INDEX "transaction_tx_hash_idx" ON "transaction"("tx_hash");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_process_key_key" ON "schedule_process"("key");

-- CreateIndex
CREATE UNIQUE INDEX "config_key_key" ON "config"("key");

-- CreateIndex
CREATE INDEX "chain_event_user_address_event_name_idx" ON "chain_event"("user_address", "event_name");

-- CreateIndex
CREATE INDEX "chain_event_block_number_idx" ON "chain_event"("block_number");

-- CreateIndex
CREATE UNIQUE INDEX "chain_event_tx_hash_log_index_key" ON "chain_event"("tx_hash", "log_index");

-- CreateIndex
CREATE UNIQUE INDEX "stake_order_chain_order_id_key" ON "stake_order"("chain_order_id");

-- CreateIndex
CREATE INDEX "stake_order_user_address_status_idx" ON "stake_order"("user_address", "status");

-- CreateIndex
CREATE INDEX "block_reward_user_address_claimed_idx" ON "block_reward"("user_address", "claimed");

-- CreateIndex
CREATE INDEX "block_reward_chain_order_id_period_index_idx" ON "block_reward"("chain_order_id", "period_index");

-- CreateIndex
CREATE UNIQUE INDEX "node_subscription_chain_order_id_key" ON "node_subscription"("chain_order_id");

-- CreateIndex
CREATE INDEX "node_subscription_user_address_idx" ON "node_subscription"("user_address");

-- CreateIndex
CREATE INDEX "node_subscription_status_idx" ON "node_subscription"("status");

-- CreateIndex
CREATE UNIQUE INDEX "genesis_node_user_address_key" ON "genesis_node"("user_address");

-- CreateIndex
CREATE INDEX "performance_snapshot_team_level_idx" ON "performance_snapshot"("team_level");

-- CreateIndex
CREATE UNIQUE INDEX "performance_snapshot_address_year_month_day_key" ON "performance_snapshot"("address", "year", "month", "day");

-- CreateIndex
CREATE INDEX "reward_flow_user_address_source_type_idx" ON "reward_flow"("user_address", "source_type");

-- CreateIndex
CREATE INDEX "reward_flow_from_address_idx" ON "reward_flow"("from_address");

-- CreateIndex
CREATE INDEX "reward_flow_created_at_idx" ON "reward_flow"("created_at");

-- CreateIndex
CREATE INDEX "node_release_log_subscription_id_idx" ON "node_release_log"("subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "node_release_log_subscription_id_executed_at_key" ON "node_release_log"("subscription_id", "executed_at");

-- CreateIndex
CREATE INDEX "token_price_candle_interval_timestamp_idx" ON "token_price_candle"("interval", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "token_price_candle_interval_timestamp_key" ON "token_price_candle"("interval", "timestamp");

-- AddForeignKey
ALTER TABLE "user_balance" ADD CONSTRAINT "user_balance_address_fkey" FOREIGN KEY ("address") REFERENCES "user_info"("address") ON DELETE RESTRICT ON UPDATE CASCADE;

