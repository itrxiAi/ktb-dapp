-- AlterEnum
ALTER TYPE "TxFlowStatus" ADD VALUE 'SENDING';
ALTER TYPE "TxFlowStatus" ADD VALUE 'SUBMITTED';

-- AlterTable
ALTER TABLE "transaction"
ADD COLUMN "sender_nonce" INTEGER,
ADD COLUMN "send_started_at" TIMESTAMP(3),
ADD COLUMN "submitted_at" TIMESTAMP(3),
ADD COLUMN "confirmed_at" TIMESTAMP(3);
