import { processWithdrawalConfirmations, processWithdrawalSending } from '@/lib/balance';

export async function handleTxSendingBatch() {
  return await processWithdrawalSending();
}

export async function handleTxConfirmBatch() {
  return await processWithdrawalConfirmations();
}
