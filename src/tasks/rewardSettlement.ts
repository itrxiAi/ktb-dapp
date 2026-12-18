import Decimal from 'decimal.js';
import { RewardType, TokenType, TxFlowStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { GENERATION_RATES, GENERATION_REWARD_TIERS, TEAM_LEVEL_RATES, VALID_HOLDING_THRESHOLD_USDT } from '@/constants';
import { creditOffchainBalance } from '@/lib/offchain-balance';

function dayRange(year: number, month: number, day: number) {
  return {
    start: new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0)),
    end: new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0)),
  };
}

function unlockedGenerations(selfHoldingUsdt: Decimal, directCount: number) {
  let unlocked = 0;
  for (const tier of GENERATION_REWARD_TIERS) {
    if (selfHoldingUsdt.gte(tier.investmentUsdt) && directCount >= tier.requiredReferrals) unlocked = tier.generation;
  }
  return unlocked;
}

export async function processRewardSettlement(year: number, month: number, day: number) {
  const { start, end } = dayRange(year, month, day);
  const settlementDateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const settlementCreatedAt = new Date(end.getTime() - 1);
  const [snapshots, rewards, users] = await Promise.all([
    prisma.performance_snapshot.findMany({ where: { year, month, day } }),
    prisma.block_reward.findMany({ where: { created_at: { gte: start, lt: end } }, orderBy: { id: 'asc' } }),
    prisma.user_info.findMany({ select: { address: true, superior: true, is_valid: true } }),
  ]);

  if (!snapshots.length) return { status: 'skipped', reason: 'performance snapshot missing' };
  if (!rewards.length) return { status: 'success', settled: 0, rewardRows: 0 };

  const snapshotByAddress = new Map(snapshots.map((item) => [item.address.toLowerCase(), item]));
  const userByAddress = new Map(users.map((item) => [item.address.toLowerCase(), item]));

  // Generation unlock requires VALID direct referrals: a referee counts only when their
  // own holding (stake + node) reached the 100U validity threshold in the same day's snapshot.
  const validDirectCount = new Map<string, number>();
  for (const user of users) {
    if (!user.superior) continue;
    const childSnapshot = snapshotByAddress.get(user.address.toLowerCase());
    const childHolding = childSnapshot ? new Decimal(childSnapshot.self_holding_usdt.toString()) : new Decimal(0);
    if (!childHolding.gte(VALID_HOLDING_THRESHOLD_USDT)) continue;
    const superiorAddress = user.superior.toLowerCase();
    validDirectCount.set(superiorAddress, (validDirectCount.get(superiorAddress) || 0) + 1);
  }
  const tokenPrice = new Decimal(snapshots[0].token_price.toString());
  const aggregated = new Map<string, {
    userAddress: string;
    fromAddress: string;
    sourceType: RewardType;
    generation: number | null;
    amount: Decimal;
  }>();

  for (const reward of rewards) {
    const rewardAmount = new Decimal(reward.amount.toString());
    if (rewardAmount.lte(0)) continue;
    let current = userByAddress.get(reward.user_address.toLowerCase());
    let generation = 0;
    let distributedTeamRate = 0;
    const visited = new Set<string>();

    while (current?.superior) {
      const superiorAddress = current.superior.toLowerCase();
      if (visited.has(superiorAddress)) break;
      visited.add(superiorAddress);
      generation++;
      const superior = userByAddress.get(superiorAddress);
      const snapshot = snapshotByAddress.get(superiorAddress);
      if (!superior || !snapshot) break;

      const unlocked = unlockedGenerations(new Decimal(snapshot.self_holding_usdt.toString()), validDirectCount.get(superiorAddress) || 0);
      const generationRate = generation <= 11 && generation <= unlocked ? GENERATION_RATES[generation] || 0 : 0;
      const ownTeamRate = TEAM_LEVEL_RATES[snapshot.team_level] || 0;
      const teamDiffRate = Math.max(0, ownTeamRate - distributedTeamRate);

      const generationAmount = rewardAmount.mul(generationRate);
      const teamAmount = rewardAmount.mul(teamDiffRate);
      const useGeneration = generationAmount.gt(teamAmount);
      const amount = Decimal.max(generationAmount, teamAmount);

      if (amount.gt(0) && superior.is_valid) {
        const sourceType = useGeneration ? RewardType.GENERATION : RewardType.TEAM;
        const generationValue = useGeneration ? generation : null;
        const key = `${superiorAddress}:${reward.user_address.toLowerCase()}:${sourceType}:${generationValue || 0}`;
        const existing = aggregated.get(key) || {
          userAddress: superiorAddress,
          fromAddress: reward.user_address.toLowerCase(),
          sourceType,
          generation: generationValue,
          amount: new Decimal(0),
        };
        existing.amount = existing.amount.plus(amount);
        aggregated.set(key, existing);

        // Differential is consumed only by team rewards actually paid. If this upline
        // took the generation reward (or nothing), uplines above are not reduced.
        if (!useGeneration) {
          distributedTeamRate = Math.max(distributedTeamRate, ownTeamRate);
        }
      }

      current = superior;
    }
  }

  // Preload the day's existing reward rows once instead of one SELECT per reward.
  const existingRows = await prisma.reward_flow.findMany({
    where: {
      source_type: { in: [RewardType.GENERATION, RewardType.TEAM] },
      created_at: { gte: start, lt: end },
    },
    select: { user_address: true, from_address: true, source_type: true, generation: true },
  });
  const existingKeys = new Set(
    existingRows.map((row) => `${row.user_address}:${row.from_address}:${row.source_type}:${row.generation || 0}`)
  );

  let inserted = 0;
  for (const item of aggregated.values()) {
    const itemKey = `${item.userAddress}:${item.fromAddress}:${item.sourceType}:${item.generation || 0}`;
    if (existingKeys.has(itemKey)) continue;

    await prisma.$transaction(async (tx) => {
      await tx.reward_flow.create({
        data: {
          user_address: item.userAddress,
          from_address: item.fromAddress,
          source_type: item.sourceType,
          generation: item.generation,
          amount: item.amount,
          amount_usdt: item.amount.mul(tokenPrice),
          asset: TokenType.KTB,
          dedupe_key: `SETTLEMENT:${settlementDateKey}:${item.userAddress}:${item.fromAddress}:${item.sourceType}:${item.generation || 0}`,
          status: TxFlowStatus.CONFIRMED,
          created_at: settlementCreatedAt,
        },
      });
      await creditOffchainBalance({
        address: item.userAddress,
        tokenType: TokenType.KTB,
        amount: item.amount,
        tx,
      });
    });
    inserted++;
  }

  return { status: 'success', settled: rewards.length, rewardRows: inserted };
}
