import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { getNumberConfig } from '@/lib/config';
import { apiError } from '@/lib/api';

function compactNumber(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(3)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(2)}K`;
  return value.toFixed(2);
}

export async function GET() {
  try {
    const currentPrice = await getTokenPrice();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const candles = await prisma.token_price_candle.findMany({
      where: { interval: 'ONE_HOUR', timestamp: { gte: oneDayAgo } },
      orderBy: { timestamp: 'asc' },
    });
    const current = Number(currentPrice.toString());
    let high = current;
    let low = current;
    let volume = 0;
    for (const candle of candles) {
      high = Math.max(high, Number(candle.high_price.toString()));
      low = Math.min(low, Number(candle.low_price.toString()));
      volume += Number(candle.volume.toString());
    }
    const first = candles.length ? Number(candles[0].open_price.toString()) : current;
    const change = first > 0 ? ((current - first) / first) * 100 : 0;
    const supply = await getNumberConfig('KTB_TOTAL_SUPPLY', 0);
    return NextResponse.json({
      success: true,
      data: {
        currentPrice: currentPrice.toString(),
        high24h: String(high),
        low24h: String(low),
        volume24h: compactNumber(volume),
        marketCap: supply > 0 ? compactNumber(current * supply) : '0',
        priceChangePercent: change.toFixed(2),
      },
    });
  } catch (error) {
    return apiError(error, 500);
  }
}
