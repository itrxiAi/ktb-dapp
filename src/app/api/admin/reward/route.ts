import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { TokenType, TxFlowStatus, TxFlowType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { creditOffchainBalance, debitOffchainBalance } from '@/lib/offchain-balance';
import { apiError } from '@/lib/api';

/**
 * POST /api/admin/reward
 * { action: 'credit' | 'debit', address, tokenType, amount, note } 手动补偿/扣减，记 tx_flow ADJUSTMENT
 */
export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'credit' || action === 'debit') {
      const address = String(body.address || '').toLowerCase();
      if (!/^0x[a-f0-9]{40}$/.test(address)) throw new Error('INVALID_ADDRESS');
      const tokenType = body.tokenType === 'USDT' ? TokenType.USDT : TokenType.KTB;
      const amount = new Decimal(String(body.amount || 0));
      if (amount.lte(0)) throw new Error('INVALID_AMOUNT');
      const note = String(body.note || '').slice(0, 200);
      if (!note) throw new Error('NOTE_REQUIRED');

      const result = await prisma.$transaction(async (tx) => {
        if (action === 'credit') {
          await creditOffchainBalance({ address, tokenType, amount, tx });
        } else {
          await debitOffchainBalance({ address, tokenType, amount, tx });
        }
        const flow = await tx.tx_flow.create({
          data: {
            user_address: address,
            amount,
            type: TxFlowType.ADJUSTMENT,
            token_type: tokenType,
            status: TxFlowStatus.CONFIRMED,
            description: `${action === 'credit' ? 'manual credit' : 'manual debit'}: ${note}`,
          },
        });
        return { txFlowId: flow.id };
      });
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ error: 'invalid action' }, { status: 400 });
  } catch (error) {
    return apiError(error, 400);
  }
}
