import Decimal from 'decimal.js';
import { createWalletClient, http, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ACTIVE_CHAIN } from '@/lib/active-chain';
import prisma from '@/lib/prisma';
import { erc20Abi, quickSwapRouterAbi } from '@/lib/abis';
import { chainPublicClient, getPolygonRpcUrl, isConfiguredAddress, waitForTransaction } from '@/lib/chain';
import { getKtbTokenAddress, getPairUsdtAddress, getQuickSwapRouterAddress } from '@/lib/config';
import { KTB_DECIMALS, POLYGON_USDT_DECIMALS } from '@/constants';

// Mirror trading keeper: reflects OTC swap volume onto the pool so the on-chain
// chart shows the business activity. OTC fills themselves stay off-pool; this
// task periodically aggregates unmirrored orders and replays the same volume
// (1:1, both directions) through the pool with project inventory.
//
// - buy orders  -> pool buy:  fakeU input = order usdt_amount, KTB out
// - sell orders -> pool sell: KTB input   = order ktb_amount, fakeU out
//
// Each direction is executed as ONE atomic swap per run: either it lands and
// the orders get marked mirrored, or it reverts and nothing happened — there
// is no partial state. The mirror wallet must hold fakeU inventory + KTB + POL
// gas, and should be on the KTB fee-exempt list (otherwise mirror sells pay
// the 6% sell tax to ourselves for no benefit).

const SWAP_DEADLINE_SECONDS = 20 * 60;
const MIN_OUT_BPS = 9_000n; // loose 90% floor — the pool is stable and we are the only regular trader
const BPS = 10_000n;
const BATCH_LIMIT = 200;

function mirrorWalletClient(privateKey: string) {
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  return {
    account,
    client: createWalletClient({ account, chain: ACTIVE_CHAIN, transport: http(getPolygonRpcUrl()) }),
  };
}


async function quoteOut(amountIn: bigint, path: `0x${string}`[], router: `0x${string}`) {
  const amounts = (await chainPublicClient.readContract({
    address: router,
    abi: quickSwapRouterAbi,
    functionName: 'getAmountsOut',
    args: [amountIn, path],
  })) as bigint[];
  return amounts?.[amounts.length - 1] ?? 0n;
}

export async function processMirrorTrading() {
  const privateKey = process.env.MIRROR_KEEPER_PRIVATE_KEY;
  if (!privateKey) return { status: 'skipped', reason: 'MIRROR_KEEPER_PRIVATE_KEY not configured' };

  const orders = await prisma.swap_order.findMany({
    where: { mirrored_at: null },
    orderBy: { id: 'asc' },
    take: BATCH_LIMIT,
  });
  if (!orders.length) return { status: 'skipped', reason: 'no unmirrored orders' };

  const buyOrders = orders.filter((o) => o.direction !== 'sell');
  const sellOrders = orders.filter((o) => o.direction === 'sell');
  const buyFakeUInput = buyOrders.reduce((sum, o) => sum.plus(new Decimal(o.usdt_amount.toString())), new Decimal(0));
  const sellKtbInput = sellOrders.reduce((sum, o) => sum.plus(new Decimal(o.ktb_amount.toString())), new Decimal(0));

  const [ktbAddress, fakeUsdtAddress, routerAddress] = await Promise.all([
    getKtbTokenAddress(),
    getPairUsdtAddress(),
    getQuickSwapRouterAddress(),
  ]);
  if (!isConfiguredAddress(ktbAddress) || !isConfiguredAddress(fakeUsdtAddress) || !isConfiguredAddress(routerAddress)) {
    return { status: 'skipped', reason: 'chain addresses not configured' };
  }

  const { account, client } = mirrorWalletClient(privateKey);
  const router = routerAddress as `0x${string}`;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + SWAP_DEADLINE_SECONDS);
  const results: { direction: string; txHash?: string; input?: string; error?: string }[] = [];

  async function ensureAllowance(token: `0x${string}`, needed: bigint) {
    const allowance = (await chainPublicClient.readContract({
      address: token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [account.address, router],
    })) as bigint;
    if (allowance >= needed) return;
    const hash = await client.writeContract({
      address: token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [router, parseUnits('100000000000', 18)],
    });
    await waitForTransaction(hash);
  }

  async function mirrorOne(direction: 'buy' | 'sell', tokenIn: `0x${string}`, amountIn: bigint, path: `0x${string}`[]) {
    if (amountIn <= 0n) return;
    const expected = await quoteOut(amountIn, path, router);
    if (expected <= 0n) throw new Error(`${direction} quote failed`);
    const minOut = (expected * MIN_OUT_BPS) / BPS;
    await ensureAllowance(tokenIn, amountIn);
    const hash = await client.writeContract({
      address: router,
      abi: quickSwapRouterAbi,
      functionName: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
      args: [amountIn, minOut, path, account.address, deadline],
    });
    const receipt = await waitForTransaction(hash);
    if (receipt.status !== 'success') throw new Error(`${direction} mirror swap reverted`);
    return hash;
  }

  // Sell mirror first (KTB -> fakeU), then buy mirror (fakeU -> KTB).
  // Order within the run barely matters; both are atomic per direction.
  let sellDone = false;
  let buyDone = false;

  if (sellKtbInput.gt(0)) {
    try {
      const amountIn = parseUnits(sellKtbInput.toFixed(), KTB_DECIMALS);
      const txHash = await mirrorOne('sell', ktbAddress as `0x${string}`, amountIn, [ktbAddress, fakeUsdtAddress] as `0x${string}`[]);
      results.push({ direction: 'sell', txHash, input: `${sellKtbInput.toFixed()} KTB` });
      sellDone = true;
    } catch (error) {
      results.push({ direction: 'sell', error: error instanceof Error ? error.message : String(error) });
    }
  } else {
    sellDone = true;
  }

  if (buyFakeUInput.gt(0)) {
    try {
      const amountIn = parseUnits(buyFakeUInput.toFixed(), POLYGON_USDT_DECIMALS);
      const txHash = await mirrorOne('buy', fakeUsdtAddress as `0x${string}`, amountIn, [fakeUsdtAddress, ktbAddress] as `0x${string}`[]);
      results.push({ direction: 'buy', txHash, input: `${buyFakeUInput.toFixed()} fUSDT` });
      buyDone = true;
    } catch (error) {
      results.push({ direction: 'buy', error: error instanceof Error ? error.message : String(error) });
    }
  } else {
    buyDone = true;
  }

  // Mark orders mirrored only when their direction's swap actually landed.
  // A failed direction stays unmirrored and retries next run — safe because
  // the swap is atomic: nothing was mirrored for it yet.
  const now = new Date();
  let marked = 0;
  if (sellDone && sellOrders.length) {
    const r = await prisma.swap_order.updateMany({
      where: { id: { in: sellOrders.map((o) => o.id) }, mirrored_at: null },
      data: { mirrored_at: now },
    });
    marked += r.count;
  }
  if (buyDone && buyOrders.length) {
    const r = await prisma.swap_order.updateMany({
      where: { id: { in: buyOrders.map((o) => o.id) }, mirrored_at: null },
      data: { mirrored_at: now },
    });
    marked += r.count;
  }

  return {
    status: 'success',
    processed: orders.length,
    mirrored: marked,
    mirrorWallet: account.address.toLowerCase(),
    results,
  };
}
