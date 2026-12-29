import { ethers, network } from 'hardhat';
import { ktbConfig } from './config';

const FACTORY_ABI = [
  'function getPair(address tokenA, address tokenB) external view returns (address pair)',
  'function createPair(address tokenA, address tokenB) external returns (address pair)',
];
const ROUTER_ABI = [
  'function addLiquidity(address tokenA,address tokenB,uint amountADesired,uint amountBDesired,uint amountAMin,uint amountBMin,address to,uint deadline) external returns (uint amountA,uint amountB,uint liquidity)',
];
const ERC20_ABI = [
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
];
const KTB_ABI = [
  'function setPair(address pair, bool value) external',
  'function isPair(address pair) view returns (bool)',
  'function mint(address to, uint256 amount) external',
  'function balanceOf(address account) view returns (uint256)',
  'function approve(address spender, uint256 amount) external returns (bool)',
];

const DEFAULT_QUICKSWAP_FACTORY = '0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32';
const DEFAULT_QUICKSWAP_ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';
const DEFAULT_REAL_USDT = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';

function log(step: string, msg: string) {
  console.log(`\n[${step}] ${msg}`);
}

/**
 * 最小版迁移：全 OTC 架构下只替换 FakeUSDT 并重建交易池，KTB/Staking 不动。
 *
 * 背景：旧 FakeUSDT 带 vault 兑付钩子且不可升级，必须整体换新。
 * 旧池 LP 已打入黑洞无法撤出，池内 KTB 永久封存（占流通量的展示成本，
 * 必要时 owner 可 mint 补足新池流动性——反正供应无上限）。
 *
 * 步骤：
 *   1. 部署新 FakeUSDT（无 vault 钩子；默认 100 亿铸给 deployer）
 *   2. 锚定池 新fUSDT/真USDT：建池 → setNoSwapPair → 加 dust（1:1）
 *   3. 交易池 KTB/新fUSDT：建池 → 加流动性（比例=开盘价，LP 打黑洞）
 *   4. ktb.setPair(新池, true) 注册税逻辑；可选 ktb.setPair(旧池, false) 除名旧池
 *
 * 环境变量：
 *   KTB_TOKEN_ADDRESS       必填，现有 KTB 地址
 *   OLD_PAIR_ADDRESS        可选，填了则在最后除名旧池
 *   FAKE_USDT_INITIAL_SUPPLY 默认 10000000000（100 亿）
 *   LP_KTB_AMOUNT           交易池 KTB，默认 40000000（不足且 deployer 是 owner 时自动 mint）
 *   LP_FAKE_USDT_AMOUNT     交易池 fUSDT，默认 40000000 → 开盘价 1U
 *   ANCHOR_LP_USDT_AMOUNT   锚定池真U数量，默认 0.01（需 deployer 持有真U）
 *   QUICKSWAP_FACTORY / QUICKSWAP_ROUTER / REAL_USDT_ADDRESS  默认 Polygon 主网值
 *
 * 前置条件：deployer 是 KTB owner（setPair/mint 需要），有 POL gas + 少量真 USDT。
 */
async function main(): Promise<void> {
  const [deployerSigner] = await ethers.getSigners();
  const deployer = await deployerSigner.getAddress();
  console.log(`Deployer: ${deployer} on ${network.name}`);

  const ktbAddress = process.env.KTB_TOKEN_ADDRESS;
  if (!ktbAddress || !ethers.isAddress(ktbAddress)) throw new Error('KTB_TOKEN_ADDRESS required');

  const realUsdtAddress = process.env.REAL_USDT_ADDRESS ?? DEFAULT_REAL_USDT;
  const factoryAddress = process.env.QUICKSWAP_FACTORY ?? DEFAULT_QUICKSWAP_FACTORY;
  const routerAddress = process.env.QUICKSWAP_ROUTER ?? DEFAULT_QUICKSWAP_ROUTER;
  const deadline = () => Math.floor(Date.now() / 1000) + 600;

  // ── 1. 新 FakeUSDT ──
  log('1', 'Deploying new FakeUSDT (no vault hook)...');
  const fakeName = process.env.FAKE_USDT_NAME ?? 'USDT';
  const fakeSymbol = process.env.FAKE_USDT_SYMBOL ?? 'USDT';
  const fakeSupply = BigInt(process.env.FAKE_USDT_INITIAL_SUPPLY ?? '10000000000');
  const FakeUSDT = await ethers.getContractFactory('FakeUSDT');
  const fakeUsdt = await FakeUSDT.deploy(fakeName, fakeSymbol, fakeSupply, deployer);
  await fakeUsdt.waitForDeployment();
  const fakeUsdtAddress = await fakeUsdt.getAddress();
  console.log(`  FakeUSDT: ${fakeUsdtAddress}`);

  const factory = new ethers.Contract(factoryAddress, FACTORY_ABI, deployerSigner);
  const router = new ethers.Contract(routerAddress, ROUTER_ABI, deployerSigner);
  const realUsdt = new ethers.Contract(realUsdtAddress, ERC20_ABI, deployerSigner);
  const fakeErc20 = new ethers.Contract(fakeUsdtAddress, ERC20_ABI, deployerSigner);
  const ktb = new ethers.Contract(ktbAddress, KTB_ABI, deployerSigner);

  // ── 2. 锚定池 ──
  log('2', 'Creating anchor pair fUSDT/USDT + setNoSwapPair...');
  let anchorPair = await factory.getPair(fakeUsdtAddress, realUsdtAddress);
  if (anchorPair === ethers.ZeroAddress) {
    await (await factory.createPair(fakeUsdtAddress, realUsdtAddress)).wait();
    anchorPair = await factory.getPair(fakeUsdtAddress, realUsdtAddress);
    console.log(`  created: ${anchorPair}`);
  } else {
    console.log(`  already exists: ${anchorPair}`);
  }
  await (await fakeUsdt.setNoSwapPair(anchorPair)).wait();
  console.log('  noSwapPair set (only lpManager can touch)');

  const anchorAmount = ethers.parseUnits(process.env.ANCHOR_LP_USDT_AMOUNT ?? '0.01', 6);
  const realBal: bigint = await realUsdt.balanceOf(deployer);
  if (realBal < anchorAmount) {
    throw new Error(`real USDT insufficient: have ${Number(realBal) / 1e6} need ${Number(anchorAmount) / 1e6}`);
  }
  await (await fakeUsdt.approve(routerAddress, anchorAmount)).wait();
  await (await realUsdt.approve(routerAddress, anchorAmount)).wait();
  await (
    await router.addLiquidity(fakeUsdtAddress, realUsdtAddress, anchorAmount, anchorAmount, 0, 0, '0x000000000000000000000000000000000000dEaD', deadline())
  ).wait();
  console.log('  anchor liquidity added (LP -> dead)');

  // ── 3. 交易池 KTB/新fUSDT ──
  log('3', 'Creating trading pair KTB/fUSDT...');
  let tradePair = await factory.getPair(ktbAddress, fakeUsdtAddress);
  if (tradePair === ethers.ZeroAddress) {
    await (await factory.createPair(ktbAddress, fakeUsdtAddress)).wait();
    tradePair = await factory.getPair(ktbAddress, fakeUsdtAddress);
    console.log(`  created: ${tradePair}`);
  } else {
    console.log(`  already exists: ${tradePair}`);
  }

  const lpKtb = process.env.LP_KTB_AMOUNT ?? '40000000';
  const lpFake = process.env.LP_FAKE_USDT_AMOUNT ?? '40000000';
  const ktbAmount = ethers.parseUnits(lpKtb, 18);
  const fakeAmount = ethers.parseUnits(lpFake, 6);
  console.log(`  opening price: ${lpFake} fUSDT / ${lpKtb} KTB = ${Number(lpFake) / Number(lpKtb)} U per KTB`);

  const ktbBal: bigint = await ktb.balanceOf(deployer);
  if (ktbBal < ktbAmount) {
    const shortfall = ktbAmount - ktbBal;
    console.log(`  KTB shortfall ${ethers.formatUnits(shortfall, 18)}, minting (requires owner)...`);
    await (await ktb.mint(deployer, shortfall)).wait();
  }
  const fakeBal: bigint = await fakeErc20.balanceOf(deployer);
  if (fakeBal < fakeAmount) throw new Error(`fUSDT insufficient: have ${fakeBal} need ${fakeAmount}`);

  await (await ktb.approve(routerAddress, ktbAmount)).wait();
  await (await fakeUsdt.approve(routerAddress, fakeAmount)).wait();
  await (
    await router.addLiquidity(ktbAddress, fakeUsdtAddress, ktbAmount, fakeAmount, 0, 0, '0x000000000000000000000000000000000000dEaD', deadline())
  ).wait();
  console.log('  trading liquidity added (LP -> dead)');

  // ── 4. 注册新池 / 除名旧池 ──
  log('4', 'Registering new pair in KTB...');
  if (!(await ktb.isPair(tradePair))) {
    await (await ktb.setPair(tradePair, true)).wait();
    console.log('  registered');
  } else {
    console.log('  already registered');
  }
  const oldPair = (process.env.OLD_PAIR_ADDRESS ?? '').trim();
  if (ethers.isAddress(oldPair)) {
    if (await ktb.isPair(oldPair)) {
      await (await ktb.setPair(oldPair, false)).wait();
      console.log(`  old pair ${oldPair} unregistered (zombie pool disowned)`);
    }
  } else {
    console.log('  OLD_PAIR_ADDRESS not set — 旧池未除名，确认后可手动 setPair(旧池,false)');
  }

  console.log('\n========== migration result ==========');
  console.log(`FAKE_USDT_ADDRESS=${fakeUsdtAddress}`);
  console.log(`KTB_USDT_PAIR=${tradePair}`);
  console.log(`ANCHOR_PAIR=${anchorPair}`);
  console.log('======================================');
  console.log('后端 config 表需更新：');
  console.log(`  PAIR_USDT_ADDRESS=${fakeUsdtAddress}`);
  console.log(`  KTB_USDT_PAIR_ADDRESS=${tradePair}`);
  console.log('旧 vault/旧池/旧假U 整体废弃，无需任何收尾操作。');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
