export interface OperationPayload {
  operationType: string;
  amount: number | string;
  tokenType?: string;
  description?: string;
  walletAddress: string;
  timestamp: number;
}

export async function generateOperationHash(params: OperationPayload): Promise<string> {
  const tokenType = params.tokenType || 'KTB';
  return [
    params.timestamp,
    params.operationType,
    params.amount,
    params.walletAddress.toLowerCase(),
    params.description || '',
    tokenType,
  ].join(':');
}
