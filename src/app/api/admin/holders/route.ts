import { NextRequest, NextResponse } from 'next/server';
import { formatUnits } from 'viem';
import Decimal from 'decimal.js';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';
import { KTB_DECIMALS } from '@/constants';

interface TokenHolderRow {
  address: string;
  balance: string;
  updated_at: Date;
}

/** GET /api/admin/holders?limit=30 — 链上 KTB 持币 Top 榜（holderSync 同步） */
export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get('limit')) || 30, 1), 200);
    const rows = await prisma.$queryRaw<TokenHolderRow[]>`
      SELECT "address", "balance", "updated_at"
      FROM "token_holder"
      WHERE "balance" <> '0'
      ORDER BY LENGTH("balance") DESC, "balance" DESC, "address" ASC
      LIMIT ${limit}
    `;
    const data = rows.map((row, index) => ({
      rank: index + 1,
      address: row.address,
      balance: new Decimal(formatUnits(BigInt(row.balance), KTB_DECIMALS)).toFixed(4),
      rawBalance: row.balance,
      updatedAt: row.updated_at.toISOString(),
    }));
    const total = await prisma.token_holder.count();
    return NextResponse.json({ data, total });
  } catch (error) {
    return apiError(error, 500);
  }
}
