-- Token holder mirror populated by the chunked KTB Transfer-event scanner.
-- balance is the exact raw uint256 wei value encoded as a canonical decimal string.

-- CreateTable
CREATE TABLE "token_holder" (
    "address" TEXT NOT NULL,
    "balance" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "token_holder_pkey" PRIMARY KEY ("address")
);

-- Supports top-holder ordering without casting uint256 strings on every query.
CREATE INDEX "token_holder_balance_desc_idx" ON "token_holder" ((LENGTH("balance")) DESC, "balance" DESC, "address" ASC);
