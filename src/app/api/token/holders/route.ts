import { NextResponse } from 'next/server';
import { getAddress } from 'viem';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

interface TokenHolderRow {
  address: string;
  balance: string;
}

/**
 * GET /api/token/holders
 * Response: [{ rank, address, balance }] sorted by balance descending.
 * `balance` is the exact raw on-chain wei value (KTB has 18 decimals), serialized
 * as a decimal string so uint256 precision is never lost. `address` is EIP-55 checksum cased.
 */
export async function GET() {
  try {
    const rows = await prisma.$queryRaw<TokenHolderRow[]>`
      SELECT "address", "balance"
      FROM "token_holder"
      WHERE "balance" <> '0'
      ORDER BY LENGTH("balance") DESC, "balance" DESC, "address" ASC
      LIMIT 10
    `;

    return NextResponse.json(
      rows.map((row, index) => ({
        rank: index + 1,
        address: getAddress(row.address),
        balance: row.balance,
      })),
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiError(error, 500);
  }
}
