import Decimal from 'decimal.js';
import { Prisma, TokenType } from '@prisma/client';
import prisma from '@/lib/prisma';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/offchain-balance.ts is server-only');
}

export async function ensureUserBalance(addressInput: string, tx?: Prisma.TransactionClient | typeof prisma) {
  const address = addressInput.toLowerCase();
  const client = (tx || prisma) as typeof prisma;
  return await client.user_balance.upsert({
    where: { address },
    create: { address },
    update: {},
  });
}

export async function creditOffchainBalance(params: {
  address: string;
  tokenType: TokenType;
  amount: string | number | Decimal;
  tx?: Prisma.TransactionClient | typeof prisma;
}) {
  const amount = new Decimal(params.amount);
  if (amount.lte(0)) return;
  const client = params.tx || prisma;
  const address = params.address.toLowerCase();
  await ensureUserBalance(address, client);
  await client.user_balance.update({
    where: { address },
    data: params.tokenType === TokenType.KTB
      ? { token_points: { increment: amount } }
      : { usdt_points: { increment: amount } },
  });
}

export async function debitOffchainBalance(params: {
  address: string;
  tokenType: TokenType;
  amount: string | number | Decimal;
  tx?: Prisma.TransactionClient | typeof prisma;
}) {
  const amount = new Decimal(params.amount);
  if (amount.lte(0)) throw new Error('INVALID_AMOUNT');
  const client = params.tx || prisma;
  const address = params.address.toLowerCase();
  await ensureUserBalance(address, client);

  const updated = params.tokenType === TokenType.KTB
    ? await client.user_balance.updateMany({
        where: { address, token_points: { gte: amount } },
        data: { token_points: { decrement: amount } },
      })
    : await client.user_balance.updateMany({
        where: { address, usdt_points: { gte: amount } },
        data: { usdt_points: { decrement: amount } },
      });
  if (!updated.count) throw new Error('INSUFFICIENT_BALANCE');
}

export async function getOffchainBalances(addressInput: string) {
  const address = addressInput.toLowerCase();
  const balance = await ensureUserBalance(address);
  return {
    ktb: new Decimal(balance.token_points.toString()),
    usdt: new Decimal(balance.usdt_points.toString()),
    raw: balance,
  };
}
