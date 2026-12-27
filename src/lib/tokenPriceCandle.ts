import Decimal from 'decimal.js';
import { TimeInterval } from '@prisma/client';
import prisma from '@/lib/prisma';
import { isConfiguredAddress, readPairPriceUsdt } from '@/lib/chain';
import { getKtbTokenAddress } from '@/lib/config';

const PRICE_CACHE_MS = 55_000;

let memoryPriceCache: { price: Decimal; expiresAt: number } | null = null;

export async function getCandles(interval: TimeInterval, startTime: Date, endTime: Date) {
  return await prisma.token_price_candle.findMany({
    where: {
      interval,
      timestamp: { gte: startTime, lte: endTime },
    },
    orderBy: { timestamp: 'asc' },
  });
}

async function getCachedPrice() {
  if (memoryPriceCache && memoryPriceCache.expiresAt > Date.now()) {
    return memoryPriceCache.price;
  }
  return null;
}

export async function setCachedPrice(price: Decimal) {
  memoryPriceCache = { price, expiresAt: Date.now() + PRICE_CACHE_MS };
}

export async function refreshTokenPriceFromPair() {
  const price = await readPairPriceUsdt();
  if (price && price.gt(0)) {
    await setCachedPrice(price);
  }
  return price;
}

export async function getTokenPrice(): Promise<Decimal> {
  const tokenAddress = await getKtbTokenAddress();
  if (!isConfiguredAddress(tokenAddress)) return new Decimal(0);
  const cached = await getCachedPrice();
  if (cached && cached.gt(0)) return cached;

  const live = await refreshTokenPriceFromPair();
  if (live && live.gt(0)) return live;

  const latest = await prisma.token_price_candle.findFirst({
    orderBy: { timestamp: 'desc' },
    select: { close_price: true },
  });
  return latest ? new Decimal(latest.close_price.toString()) : new Decimal(0);
}

export function getIntervalStart(timestamp: Date, interval: TimeInterval) {
  const result = new Date(timestamp);
  result.setUTCSeconds(0, 0);
  switch (interval) {
    case TimeInterval.FIVE_MIN:
      result.setUTCMinutes(Math.floor(result.getUTCMinutes() / 5) * 5);
      break;
    case TimeInterval.FIFTEEN_MIN:
      result.setUTCMinutes(Math.floor(result.getUTCMinutes() / 15) * 15);
      break;
    case TimeInterval.THIRTY_MIN:
      result.setUTCMinutes(Math.floor(result.getUTCMinutes() / 30) * 30);
      break;
    case TimeInterval.ONE_HOUR:
      result.setUTCMinutes(0);
      break;
    case TimeInterval.ONE_DAY:
      result.setUTCMinutes(0);
      result.setUTCHours(0);
      break;
    case TimeInterval.ONE_WEEK: {
      result.setUTCMinutes(0);
      result.setUTCHours(0);
      const day = result.getUTCDay() || 7;
      result.setUTCDate(result.getUTCDate() - day + 1);
      break;
    }
  }
  return result;
}

export async function updateCandleWithCurrentPrice(interval: TimeInterval, timestamp: Date, currentPrice: Decimal) {
  const startTime = getIntervalStart(timestamp, interval);
  const existing = await prisma.token_price_candle.findUnique({
    where: { interval_timestamp: { interval, timestamp: startTime } },
  });
  const price = new Decimal(currentPrice);

  if (!existing) {
    await prisma.token_price_candle.create({
      data: {
        interval,
        timestamp: startTime,
        open_price: price,
        close_price: price,
        high_price: price,
        low_price: price,
        volume: 0,
      },
    });
    return;
  }

  await prisma.token_price_candle.update({
    where: { id: existing.id },
    data: {
      close_price: price,
      high_price: Decimal.max(new Decimal(existing.high_price.toString()), price),
      low_price: Decimal.min(new Decimal(existing.low_price.toString()), price),
    },
  });
}

export async function getLastCandleUpdate(interval: TimeInterval) {
  const candle = await prisma.token_price_candle.findFirst({
    where: { interval },
    orderBy: { timestamp: 'desc' },
    select: { updated_at: true },
  });
  return candle?.updated_at || null;
}
