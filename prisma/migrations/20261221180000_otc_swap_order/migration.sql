-- OTC buy orders. payment_tx_hash is the user's real-USDT transfer into the
-- collection wallet; transaction_id points at the queued hot-wallet KTB delivery.

-- CreateTable
CREATE TABLE "swap_order" (
    "id" SERIAL NOT NULL,
    "user_address" TEXT NOT NULL,
    "payment_tx_hash" TEXT NOT NULL,
    "usdt_amount" DECIMAL(65,6) NOT NULL,
    "pool_price" DECIMAL(65,18) NOT NULL,
    "ktb_amount" DECIMAL(65,18) NOT NULL,
    "turbo_claimed" DECIMAL(65,18) NOT NULL DEFAULT 0,
    "transaction_id" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "swap_order_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "swap_order_payment_tx_hash_key" ON "swap_order"("payment_tx_hash");

-- CreateIndex
CREATE UNIQUE INDEX "swap_order_transaction_id_key" ON "swap_order"("transaction_id");

-- CreateIndex
CREATE INDEX "swap_order_user_address_created_at_idx" ON "swap_order"("user_address", "created_at");

-- CreateIndex
CREATE INDEX "swap_order_status_idx" ON "swap_order"("status");

-- AddForeignKey
ALTER TABLE "swap_order" ADD CONSTRAINT "swap_order_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
