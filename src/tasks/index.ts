import cron from 'node-cron';
import '@/utils/logger';
import { getCronConfig } from '@/lib/config';
import { runIndexer, reconcileStakeMirror } from '@/tasks/indexer';
import { runHolderSync } from '@/tasks/holderSync';
import { processTokenPrice } from '@/tasks/tokenPrice';
import { processNodeRelease } from '@/tasks/nodeRelease';
import { processPerformanceSnapshot } from '@/tasks/performance';
import { processStakeAccrualSnapshot } from '@/tasks/stakeAccrual';
import { processRewardSettlement } from '@/tasks/rewardSettlement';
import { handleTxConfirmBatch, handleTxSendingBatch } from '@/tasks/transactions';
import { autoTaxConversion, executePoolDeflation, getKeeperStatus, rewardFundingWatch } from '@/tasks/keeper';

declare global {
  var cronJobsInitialized: boolean | undefined;
}

function yesterdayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
}

async function safeRun(name: string, fn: () => Promise<unknown>) {
  try {
    const result = await fn();
    console.log(`[cron] ${name} completed`, result || '');
  } catch (error) {
    console.error(`[cron] ${name} failed:`, error);
  }
}

export async function initCronJobs() {
  if (global.cronJobsInitialized) return { status: 'already_initialized' };
  console.log('Initializing KTB cron jobs...');

  const [
    fastCron,
    nodeReleaseCron,
    performanceSnapshotCron,
    rewardSettlementCron,
    reconciliationCron,
    poolDeflationCron,
    rewardFundingWatchCron,
    stakeAccrualCron,
    taxConversionCron,
    holderSyncCron,
  ] = await Promise.all([
    getCronConfig('INDEXER_CRON', '* * * * *'),
    getCronConfig('NODE_RELEASE_CRON', '0 9 * * *'),
    getCronConfig('PERFORMANCE_SNAPSHOT_CRON', '59 23 * * *'),
    getCronConfig('REWARD_SETTLEMENT_CRON', '20 0 * * *'),
    getCronConfig('RECONCILIATION_CRON', '30 1 * * *'),
    getCronConfig('POOL_DEFLATION_CRON', '0 2 * * *'),
    getCronConfig('REWARD_FUNDING_WATCH_CRON', '0 * * * *'),
    getCronConfig('STAKE_ACCRUAL_CRON', '7 * * * *'),
    getCronConfig('TAX_CONVERSION_CRON', '*/10 * * * *'),
    getCronConfig('HOLDER_SYNC_CRON', '* * * * *'),
  ]);

  cron.schedule(fastCron, async () => {
    await safeRun('indexer', runIndexer);
    await safeRun('tokenPrice', processTokenPrice);
    await safeRun('withdrawalSending', handleTxSendingBatch);
    await safeRun('withdrawalConfirmations', handleTxConfirmBatch);
  });

  // Holder bootstrap can take minutes, so it is deliberately independent of the
  // fast pipeline; overlapping minute ticks are skipped inside runHolderSync.
  cron.schedule(holderSyncCron, async () => {
    await safeRun('holderSync', runHolderSync);
  });

  cron.schedule(nodeReleaseCron, async () => {
    await safeRun('nodeRelease', () => processNodeRelease());
  }, { timezone: 'Asia/Shanghai' });

  // Hourly local accrual keeps unclaimed rewards roughly current between the daily
  // 23:59 snapshots. Fully off-chain; no staking indexer required.
  cron.schedule(stakeAccrualCron, async () => {
    await safeRun('stakeAccrualHourly', () => processStakeAccrualSnapshot(new Date()));
  }, { timezone: 'UTC' });

  cron.schedule(performanceSnapshotCron, async () => {
    // 23:59 UTC: accrue today's staking yield ledger and take the performance snapshot
    // together, reading current chain state directly. No historical-block backfill in cron.
    await safeRun('stakeAccrual', async () => {
      const now = new Date();
      const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
      const accrual = await processStakeAccrualSnapshot(endOfToday);
      if (accrual.status !== 'success' || accrual.failed) throw new Error(`stake accrual incomplete: ${JSON.stringify(accrual)}`);
      return accrual;
    });
    await safeRun('performanceSnapshot', () => processPerformanceSnapshot());
  }, { timezone: 'UTC' });

  cron.schedule(rewardSettlementCron, async () => {
    const date = yesterdayUtc();
    await safeRun('rewardSettlement', async () => {
      const accrual = await processStakeAccrualSnapshot(new Date());
      if (accrual.status !== 'success' || accrual.failed) throw new Error(`stake accrual incomplete: ${JSON.stringify(accrual)}`);
      const rewards = await processRewardSettlement(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
      if (rewards.status !== 'success') throw new Error(`reward settlement incomplete: ${JSON.stringify(rewards)}`);
      return rewards;
    });
  }, { timezone: 'UTC' });

  cron.schedule(reconciliationCron, async () => {
    await safeRun('stakeReconciliation', reconcileStakeMirror);
  }, { timezone: 'UTC' });

  cron.schedule(poolDeflationCron, async () => {
    await safeRun('poolDeflation', executePoolDeflation);
  }, { timezone: 'UTC' });

  cron.schedule(taxConversionCron, async () => {
    await safeRun('taxConversion', autoTaxConversion);
  }, { timezone: 'UTC' });

  cron.schedule(rewardFundingWatchCron, async () => {
    await safeRun('rewardFundingWatch', rewardFundingWatch);
    await safeRun('keeperStatus', getKeeperStatus);
  });

  global.cronJobsInitialized = true;
  return { status: 'initialized' };
}

export async function settlement(utcYear?: number, utcMonth?: number, utcDay?: number) {
  const fallback = yesterdayUtc();
  const year = utcYear ?? fallback.getUTCFullYear();
  const month = utcMonth ?? fallback.getUTCMonth() + 1;
  const day = utcDay ?? fallback.getUTCDate();
  const snapshotDate = new Date(Date.UTC(year, month - 1, day));
  const accrualCutoff = new Date(Date.UTC(year, month - 1, day + 1));
  const accrual = await processStakeAccrualSnapshot(accrualCutoff);
  if (accrual.status !== 'success' || accrual.failed) throw new Error(`stake accrual incomplete: ${JSON.stringify(accrual)}`);
  const snapshot = await processPerformanceSnapshot(snapshotDate);
  const rewards = await processRewardSettlement(year, month, day);
  return { accrual, snapshot, rewards };
}
