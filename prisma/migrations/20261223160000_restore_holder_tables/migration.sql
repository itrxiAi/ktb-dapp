-- Restore holder-sync tables that were dropped together with the indexer cleanup.
-- token_holder feeds the top-holders ranking; schedule_process stores the scan checkpoint.

CREATE TABLE "schedule_process" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedule_process_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "token_holder" (
    "address" TEXT NOT NULL,
    "balance" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "token_holder_pkey" PRIMARY KEY ("address")
);

-- Supports top-holder ordering without casting uint256 strings on every query.
CREATE INDEX "token_holder_balance_desc_idx" ON "token_holder" ((LENGTH("balance")) DESC, "balance" DESC, "address" ASC);
