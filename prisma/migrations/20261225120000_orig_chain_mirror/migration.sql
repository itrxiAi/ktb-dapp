-- 原版链上数据镜像表（迁移/分析参考用，不参与业务逻辑）

CREATE TABLE "orig_bind" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "parent_address" TEXT NOT NULL,
    "parent_mapped" TEXT NOT NULL,
    "block" INTEGER NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "log_index" INTEGER NOT NULL,
    "bound_at" TIMESTAMP(3) NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orig_bind_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "orig_purchase" (
    "id" SERIAL NOT NULL,
    "buyer" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "principal_usd" DECIMAL(65,30) NOT NULL,
    "total_usd" DECIMAL(65,30) NOT NULL,
    "duration" INTEGER NOT NULL,
    "phase" INTEGER NOT NULL,
    "block" INTEGER NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "log_index" INTEGER NOT NULL,
    "purchased_at" TIMESTAMP(3) NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orig_purchase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "orig_genesis" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "block" INTEGER NOT NULL,
    "tx_hash" TEXT NOT NULL,
    "log_index" INTEGER NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orig_genesis_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "orig_sync_state" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "last_scanned_block" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orig_sync_state_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "orig_bind_tx_hash_log_index_key" ON "orig_bind"("tx_hash", "log_index");
CREATE INDEX "orig_bind_user_address_idx" ON "orig_bind"("user_address");
CREATE INDEX "orig_bind_parent_mapped_idx" ON "orig_bind"("parent_mapped");
CREATE UNIQUE INDEX "orig_purchase_tx_hash_log_index_key" ON "orig_purchase"("tx_hash", "log_index");
CREATE INDEX "orig_purchase_buyer_idx" ON "orig_purchase"("buyer");
CREATE INDEX "orig_purchase_phase_idx" ON "orig_purchase"("phase");
CREATE UNIQUE INDEX "orig_genesis_user_address_key" ON "orig_genesis"("user_address");
