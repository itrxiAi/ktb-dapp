import { NextRequest, NextResponse } from 'next/server';
import { validateBearerToken } from '@/utils/auth';
import { initCronJobs, settlement } from '@/tasks';
import { runIndexer, reconcileStakeMirror, rollbackChainEventsFromBlock } from '@/tasks/indexer';
import { runHolderSync } from '@/tasks/holderSync';
import { processTokenPrice } from '@/tasks/tokenPrice';
import { processNodeRelease } from '@/tasks/nodeRelease';
import { processPerformanceSnapshot } from '@/tasks/performance';
import { processRewardSettlement } from '@/tasks/rewardSettlement';
import { processStakeAccrualSnapshot } from '@/tasks/stakeAccrual';
import { handleTxConfirmBatch, handleTxSendingBatch } from '@/tasks/transactions';
import { executePoolDeflation, executeTaxConversion, rewardFundingWatch } from '@/tasks/keeper';
import { apiError } from '@/lib/api';

export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;

  try {
    const { func, year, month, day, blockNumber } = await req.json();
    const now = new Date();
    const y = Number(year ?? now.getUTCFullYear());
    const m = Number(month ?? now.getUTCMonth() + 1);
    const d = Number(day ?? now.getUTCDate());
    let result: unknown;

    switch (func) {
      case 'init':
        result = await initCronJobs();
        break;
      case 'indexer':
        result = await runIndexer();
        break;
      case 'tokenPrice':
        result = await processTokenPrice();
        break;
      case 'nodeRelease':
        // 指定日期时补跑当天的释放：取该日 UTC 中午作为执行时间，
        // 对应释放点为当日 UTC+8 09:00。不传日期则按当前时间正常执行。
        result = await processNodeRelease(
          year || month || day ? new Date(Date.UTC(y, m - 1, d, 12)) : undefined,
        );
        break;
      case 'performanceSnapshot':
        result = await processPerformanceSnapshot(new Date(Date.UTC(y, m - 1, d)));
        break;
      case 'stakeAccrual':
        result = await processStakeAccrualSnapshot(new Date(Date.UTC(y, m - 1, d + 1)));
        break;
      case 'rewardSettlement':
        result = await processRewardSettlement(y, m, d);
        break;
      case 'settlement':
        result = await settlement(y, m, d);
        break;
      case 'withdrawalSending':
        result = await handleTxSendingBatch();
        break;
      case 'withdrawalConfirmations':
        result = await handleTxConfirmBatch();
        break;
      case 'reconcileStake':
        result = await reconcileStakeMirror();
        break;
      case 'rollbackIndexer':
        result = await rollbackChainEventsFromBlock(Number(blockNumber || 0));
        break;
      case 'poolDeflation':
        result = await executePoolDeflation();
        break;
      case 'taxConversion':
        result = await executeTaxConversion();
        break;
      case 'rewardFundingWatch':
        result = await rewardFundingWatch();
        break;
      case 'holderSync':
        result = await runHolderSync();
        break;
      default:
        return NextResponse.json({ error: 'Invalid function' }, { status: 400 });
    }
    return NextResponse.json({ status: 'success', data: result });
  } catch (error) {
    return apiError(error, 500);
  }
}
