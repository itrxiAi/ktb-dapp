import { TimeInterval } from '@prisma/client';
import { getLastCandleUpdate, refreshTokenPriceFromPair, updateCandleWithCurrentPrice } from '@/lib/tokenPriceCandle';

export async function processTokenPrice() {
  const now = new Date();
  const currentPrice = await refreshTokenPriceFromPair();
  if (!currentPrice || currentPrice.lte(0)) {
    console.warn('KTB price unavailable from QuickSwap pair');
    return null;
  }

  const intervals: TimeInterval[] = [
    TimeInterval.FIVE_MIN,
    TimeInterval.FIFTEEN_MIN,
    TimeInterval.THIRTY_MIN,
    TimeInterval.ONE_HOUR,
  ];

  const lastDayUpdate = await getLastCandleUpdate(TimeInterval.ONE_DAY);
  const lastWeekUpdate = await getLastCandleUpdate(TimeInterval.ONE_WEEK);
  if (!lastDayUpdate || now.getTime() - lastDayUpdate.getTime() > 60 * 60 * 1000) {
    intervals.push(TimeInterval.ONE_DAY);
  }
  if (!lastWeekUpdate || now.getTime() - lastWeekUpdate.getTime() > 4 * 60 * 60 * 1000) {
    intervals.push(TimeInterval.ONE_WEEK);
  }

  for (const interval of intervals) {
    await updateCandleWithCurrentPrice(interval, now, currentPrice);
  }
  return currentPrice;
}
