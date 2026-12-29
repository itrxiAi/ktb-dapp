import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError, normalizeAddressParam } from '@/lib/api';
import { isEvmAddress } from '@/lib/user';

export async function GET(req: NextRequest) {
  try {
    const address = normalizeAddressParam(req.nextUrl.searchParams.get('address'));
    if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
    const orders = await prisma.swap_order.findMany({
      where: { user_address: address },
      orderBy: { created_at: 'desc' },
      take: 20,
      include: {
        transaction: {
          select: {
            id: true,
            status: true,
            tx_hash: true,
            error: true,
            confirmed_at: true,
          },
        },
      },
    });

    return NextResponse.json({
      data: orders.map((order) => ({
        id: order.id,
        user_address: order.user_address,
        payment_tx_hash: order.payment_tx_hash,
        usdt_amount: order.usdt_amount,
        pool_price: order.pool_price,
        ktb_amount: order.ktb_amount,
        direction: order.direction,
        fee_bps: order.fee_bps,
        fee_usdt: order.fee_usdt,
        turbo_claimed: order.turbo_claimed,
        status: order.status,
        created_at: order.created_at,
        updated_at: order.updated_at,
        transaction_id: order.transaction_id,
        delivery_status: order.transaction?.status || null,
        delivery_tx_hash: order.transaction?.tx_hash || null,
        delivery_error: order.transaction?.error || null,
        delivery_confirmed_at: order.transaction?.confirmed_at || null,
      })),
    });
  } catch (error) {
    return apiError(error, 400);
  }
}
