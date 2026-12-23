import prisma from '@/lib/prisma';
import { getTokenPrice } from '@/lib/tokenPriceCandle';
import { VALID_HOLDING_THRESHOLD_USDT } from '@/constants';
import {
  calculatePerformanceMetrics,
  loadPerformanceCalculationInput,
  utcDateParts,
} from '@/lib/performance-calc';

export async function processPerformanceSnapshot(date = new Date()) {
  const price = await getTokenPrice();
  if (price.lte(0)) {
    console.warn('Performance snapshot skipped because KTB price is unavailable');
    return { status: 'skipped', reason: 'price unavailable' };
  }

  const input = await loadPerformanceCalculationInput(price);
  if (!input.users.length) return { status: 'success', count: 0 };

  const calculation = calculatePerformanceMetrics({ ...input, price });
  const computations = calculation.ordered;
  const { year, month, day } = utcDateParts(date);

  await prisma.performance_snapshot.createMany({
    data: computations.map((item) => ({
      address: item.address,
      self_stake_usdt: item.selfStakeUsdt,
      self_node_usdt: item.selfNodeUsdt,
      self_holding_usdt: item.selfHoldingUsdt,
      team_holding_usdt: item.teamHoldingUsdt,
      direct_holding_usdt: item.directHoldingUsdt,
      team_claimed_usdt: item.teamClaimedUsdt,
      team_size: item.teamSize,
      direct_count: item.directCount,
      team_level: item.teamLevel,
      token_price: price,
      year,
      month,
      day,
    })),
    skipDuplicates: true,
  });

  // Batch user_info updates by (team_level, is_valid) group: at most 22 combinations
  // regardless of user count, instead of one UPDATE per user.
  const updateGroups = new Map<string, { teamLevel: number; isValid: boolean; addresses: string[] }>();
  for (const item of computations) {
    const isValid = item.selfHoldingUsdt.gte(VALID_HOLDING_THRESHOLD_USDT);
    const key = `${item.teamLevel}:${isValid}`;
    const group = updateGroups.get(key) || { teamLevel: item.teamLevel, isValid, addresses: [] };
    group.addresses.push(item.address);
    updateGroups.set(key, group);
  }
  for (const group of updateGroups.values()) {
    for (let start = 0; start < group.addresses.length; start += 1000) {
      await prisma.user_info.updateMany({
        where: { address: { in: group.addresses.slice(start, start + 1000) } },
        data: { team_level: group.teamLevel, is_valid: group.isValid },
      });
    }
  }

  return { status: 'success', count: computations.length, price: price.toFixed() };
}
