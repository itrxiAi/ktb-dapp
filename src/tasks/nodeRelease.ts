import Decimal from 'decimal.js';
import { TokenType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { creditOffchainBalance } from '@/lib/offchain-balance';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { getNodeDailyRate, getNodeDailyRateEnabled } from '@/lib/config';

export async function processNodeRelease(executeAt = new Date()) {
  const price = await getTokenPrice();
  if (price.lte(0)) {
    console.warn('Node release skipped because KTB price is unavailable');
    return { status: 'skipped', reason: 'price unavailable' };
  }

  // 每天 UTC+8（Asia/Shanghai，固定 +8 无夏令时）09:00 发放，
  // 对应 UTC 01:00。先按 +8 偏移算出 UTC+8 日历日，再取该日 UTC 01:00。
  const shifted = new Date(executeAt.getTime() + 8 * 3_600_000);
  const releaseTime = new Date(Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    1,
    0,
    0,
    0,
  ));
  if (executeAt.getTime() < releaseTime.getTime()) {
    releaseTime.setUTCDate(releaseTime.getUTCDate() - 1);
  }
  const subscriptions = await prisma.node_subscription.findMany({
    where: { status: 'RELEASING', start_at: { lte: releaseTime } },
    orderBy: { id: 'asc' },
  });

  // 每日释放额按当前开关和费率实时计算，对所有订阅（含历史订单）生效：
  // 开=日化模式（本金 × 日化率），关=周期模式（额度 ÷ 天数）。
  const dailyRateEnabled = await getNodeDailyRateEnabled();
  const rate180 = new Decimal(await getNodeDailyRate(180));
  const rate360 = new Decimal(await getNodeDailyRate(360));

  let releasedCount = 0;
  for (const subscription of subscriptions) {
    try {
      await prisma.$transaction(async (tx) => {
        const released = new Decimal(subscription.released_usdt.toString());
        const totalValue = new Decimal(subscription.total_value_usdt.toString());
        const dailyRelease = dailyRateEnabled
          ? new Decimal(subscription.invest_usdt.toString()).times(subscription.period_days === 180 ? rate180 : rate360)
          : totalValue.div(subscription.period_days);
        // 周期模式下 daily × period_days 等于总额度，上限不变；
        // 日化模式下总释放需放满周期天数，远高于额度。
        const total = Decimal.max(totalValue, dailyRelease.times(subscription.period_days));
        const remaining = total.minus(released);
        if (remaining.lte(0)) {
          await tx.node_subscription.update({
            where: { id: subscription.id },
            data: { status: 'DONE', daily_release: dailyRelease },
          });
          return;
        }

        const releaseUsdt = Decimal.min(dailyRelease, remaining);
        const releaseToken = releaseUsdt.div(price);
        await tx.node_release_log.create({
          data: {
            subscription_id: subscription.id,
            release_usdt: releaseUsdt,
            token_price: price,
            release_token: releaseToken,
            executed_at: releaseTime,
          },
        });
        const nextReleased = released.plus(releaseUsdt);
        await tx.node_subscription.update({
          where: { id: subscription.id },
          data: {
            released_usdt: nextReleased,
            daily_release: dailyRelease,
            claimed_token: { increment: releaseToken },
            status: nextReleased.gte(total) ? 'DONE' : 'RELEASING',
          },
        });
        await creditOffchainBalance({
          address: subscription.user_address,
          tokenType: TokenType.KTB,
          amount: releaseToken,
          tx,
        });
      });
      releasedCount++;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') continue;
      throw error;
    }
  }

  return { status: 'success', releasedCount, price: price.toFixed() };
}
