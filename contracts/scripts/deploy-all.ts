import { ethers, network, run } from 'hardhat';
import { impersonateAccount, setBalance } from '@nomicfoundation/hardhat-network-helpers';
import { ktbConfig, ktbConstructorArgs } from './config';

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
  'function transfer(address to, uint256 amount) external returns (bool)',
];

// QuickSwap / 真 USDT on Polygon mainnet
const DEFAULT_QUICKSWAP_FACTORY = '0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32';
const DEFAULT_QUICKSWAP_ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';
const DEFAULT_REAL_USDT = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';

function log(step: string, msg: string) {
  console.log(`\n[${step}] ${msg}`);
}

function envOrDeployer(key: string, deployer: string): string {
  const v = process.env[key];
  if (!v) {
    console.log(`  ${key} not set, falling back to deployer`);
    return deployer;
  }
  return ethers.getAddress(v);
}

/**
 * KTB 全量一键部署（唯一部署脚本，一组参数）—— 全 OTC 架构：
 *
 *   真实买卖全部走链下 OTC 通道；池子只承担价格展示职能，
 *   由每日 burn + 镜像交易 keeper 驱动。没有 Vault、没有兑付钩子、
 *   没有 TaxDistributor、没有 VendingMachine（卖税在 OTC 兑付时直接以
 *   真U形态扣留，后端记账分发，见后端 swap 模块）。
 *
 *   1. FakeUSDT（6 位小数，默认 100 亿铸给 deployer；纯计价符号，无任何兑付承诺）
 *   2. KTB（初始 2.1 亿铸给 deployer；无上限，owner 可随时 mint）
 *   3. 锚定池 fUSDT/真USDT：建池 → setNoSwapPair → 加 0.01+0.01（严格 1:1）
 *   4. 交易池 KTB/fUSDT：建池 → 加 4000万+4000万（开盘价 1U，池子超过 2100万 floor 使销毁机制生效）
 *      —— 两个池子的 LP 代币全部直接打入黑洞地址，流动性永久锁定
 *   5. 注册池子：ktb.setPair（加完流动性再注册避免抽税）
 *   6. ktb.setTaxWallet —— 税归集 EOA（默认 deployer，可用 KTB_TAX_WALLET 覆盖）
 *   7. 10 个 1/1 多签（签名人=deployer），注入 KTB（余额不够自动 mint）
 *
 * 环境变量（全部有默认值，零配置可跑测试；生产覆盖需要的即可）：
 *   ── 钱包 ──
 *   KTB_OWNER / KTB_HOT_WALLET / KTB_TREASURY / KTB_BURNER   默认 deployer/owner
 *   KTB_TAX_WALLET          税归集钱包，默认 deployer
 *   ── 代币参数 ──
 *   KTB_INITIAL_SUPPLY      默认 210000000（2.1 亿）
 *   KTB_POOL_FLOOR          默认 21000000（底池销毁下限）
 *   KTB_SELL_TAX_BPS        默认 600（6%）
 *   FAKE_USDT_INITIAL_SUPPLY 默认 10000000000（100 亿）
 *   ── 流动性 ──
 *   ANCHOR_LP_USDT_AMOUNT   锚定池真U数量，默认 0.01（需 deployer 持有真U！）
 *   LP_KTB_AMOUNT           交易池 KTB，默认 40000000
 *   LP_FAKE_USDT_AMOUNT     交易池 fUSDT，默认 40000000 → 开盘价 1U
 *   ── 多签 ──
 *   MULTISIG_COUNT          默认 10；DEPLOYER_KEEP deployer 自留，默认 0（全部进多签）；
 *                           其余余额平分进多签（deployer 默认清零，单地址持仓均 < 30%）
 *   ── 基础设施 ──
 *   REAL_USDT_ADDRESS       默认 Polygon 真 USDT（测试网换测试币）
 *   QUICKSWAP_FACTORY / QUICKSWAP_ROUTER  默认 Polygon QuickSwap
 *
 * 前置条件：deployer 有 POL gas + >= ANCHOR_LP_USDT_AMOUNT 的真 USDT。
 */
async function main(): Promise<void> {
  const [deployerSigner] = await ethers.getSigners();
  const deployer = await deployerSigner.getAddress();
  console.log(`Deployer: ${deployer} on ${network.name}`);
  const balanceBefore = await ethers.provider.getBalance(deployer);
  console.log(`Balance:  ${ethers.formatEther(balanceBefore)} POL`);

  const realUsdtAddress = process.env.REAL_USDT_ADDRESS ?? DEFAULT_REAL_USDT;
  const factoryAddress = process.env.QUICKSWAP_FACTORY ?? DEFAULT_QUICKSWAP_FACTORY;
  const routerAddress = process.env.QUICKSWAP_ROUTER ?? DEFAULT_QUICKSWAP_ROUTER;
  if ((await ethers.provider.getCode(factoryAddress)) === '0x') {
    throw new Error(`Factory has no code on ${network.name}: ${factoryAddress}`);
  }
  const deadline = () => Math.floor(Date.now() / 1000) + 600;

  // ── 1. FakeUSDT ──
  log('1', 'Deploying FakeUSDT...');
  const fakeName = process.env.FAKE_USDT_NAME ?? 'USDT';
  const fakeSymbol = process.env.FAKE_USDT_SYMBOL ?? 'USDT';
  const fakeSupply = BigInt(process.env.FAKE_USDT_INITIAL_SUPPLY ?? '10000000000');
  const FakeUSDT = await ethers.getContractFactory('FakeUSDT');
  const fakeUsdt = await FakeUSDT.deploy(fakeName, fakeSymbol, fakeSupply, deployer);
  await fakeUsdt.waitForDeployment();
  const fakeUsdtAddress = await fakeUsdt.getAddress();
  console.log(`  FakeUSDT: ${fakeUsdtAddress} (supply ${fakeSupply} x 10^6 -> deployer)`);

  // ── 2. KTB ──
  log('2', 'Deploying KTB...');
  if (!process.env.KTB_TAX_WALLET) {
    process.env.KTB_TAX_WALLET = deployer; // 税归集默认 deployer，生产用 KTB_TAX_WALLET 覆盖
  }
  const tokenConfig = ktbConfig(deployer);
  const KTB = await ethers.getContractFactory('KTB');
  const ktb = await KTB.deploy(...(ktbConstructorArgs(tokenConfig) as Parameters<typeof KTB.deploy>));
  await ktb.waitForDeployment();
  const ktbAddress = await ktb.getAddress();
  console.log(`  KTB: ${ktbAddress} (supply ${tokenConfig.initialSupply} -> ${tokenConfig.initialHolder})`);
  const deployerIsOwner = tokenConfig.owner.toLowerCase() === deployer.toLowerCase();

  // 自动 verify 代币合约（ave/GoPlus 开源检测的前提；失败不阻塞部署）
  if (network.name !== 'hardhat' && process.env.POLYGONSCAN_API_KEY) {
    try {
      console.log('  verifying KTB on polygonscan...');
      await new Promise((r) => setTimeout(r, 10_000)); // 等浏览器索引
      await run('verify:verify', {
        address: ktbAddress,
        constructorArguments: ktbConstructorArgs(tokenConfig),
      });
      console.log('  verified ✓');
    } catch (err) {
      console.log(`  verify failed (可稍后手动跑 verify): ${(err as Error).message?.slice(0, 120)}`);
    }
  }

  const factory = new ethers.Contract(factoryAddress, FACTORY_ABI, deployerSigner);
  const router = new ethers.Contract(routerAddress, ROUTER_ABI, deployerSigner);
  const realUsdt = new ethers.Contract(realUsdtAddress, ERC20_ABI, deployerSigner);
  const fakeErc20 = new ethers.Contract(fakeUsdtAddress, ERC20_ABI, deployerSigner);

  // ── 3. 锚定池 fUSDT/USDT ──
  log('3', 'Creating anchor pair fUSDT/USDT + setNoSwapPair...');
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

  // fork 测试专用：从币安热钱包挪点真U给 deployer（不影响主网/amoy）
  if (network.name === 'hardhat') {
    const whale = '0xe7804c37c13166fF0b37F5aE0BB07A3aEbb6e245'; // Binance hot wallet
    await impersonateAccount(whale);
    await setBalance(whale, ethers.parseEther('100'));
    const whaleSigner = await ethers.getSigner(whale);
    await (await (realUsdt.connect(whaleSigner) as typeof realUsdt).transfer(deployer, 1_000_000n) as unknown as { wait(): Promise<unknown> }).wait();
    console.log('  [fork] funded 1 USDT from whale');
  }

  log('3b', 'Adding anchor liquidity (fUSDT:USDT = 1:1)...');
  const anchorAmount = ethers.parseUnits(process.env.ANCHOR_LP_USDT_AMOUNT ?? '0.01', 6);
  const [fakeBal, realBal] = await Promise.all([
    fakeErc20.balanceOf(deployer) as Promise<bigint>,
    realUsdt.balanceOf(deployer) as Promise<bigint>,
  ]);
  if (fakeBal < anchorAmount) throw new Error(`fUSDT insufficient: have ${fakeBal} need ${anchorAmount}`);
  if (realBal < anchorAmount) {
    throw new Error(`real USDT insufficient: have ${Number(realBal) / 1e6} need ${Number(anchorAmount) / 1e6} — 先给 deployer 充真 USDT`);
  }
  await (await fakeUsdt.approve(routerAddress, anchorAmount)).wait();
  await (await realUsdt.approve(routerAddress, anchorAmount)).wait();
  const anchorTx = await router.addLiquidity(fakeUsdtAddress, realUsdtAddress, anchorAmount, anchorAmount, 0, 0, '0x000000000000000000000000000000000000dEaD', deadline());
  await anchorTx.wait();
  console.log(`  ok: ${anchorTx.hash} (${process.env.ANCHOR_LP_USDT_AMOUNT ?? '0.01'} + ${process.env.ANCHOR_LP_USDT_AMOUNT ?? '0.01'})`);

  // ── 4. 交易池 KTB/fUSDT ──
  log('4', 'Creating trading pair KTB/fUSDT...');
  let tradePair = await factory.getPair(ktbAddress, fakeUsdtAddress);
  if (tradePair === ethers.ZeroAddress) {
    await (await factory.createPair(ktbAddress, fakeUsdtAddress)).wait();
    tradePair = await factory.getPair(ktbAddress, fakeUsdtAddress);
    console.log(`  created: ${tradePair}`);
  } else {
    console.log(`  already exists: ${tradePair}`);
  }

  log('4b', 'Adding trading liquidity KTB/fUSDT (ratio = opening price)...');
  const lpKtb = process.env.LP_KTB_AMOUNT ?? '40000000';
  const lpFake = process.env.LP_FAKE_USDT_AMOUNT ?? '40000000';
  const ktbAmount = ethers.parseUnits(lpKtb, 18);
  const fakeAmount = ethers.parseUnits(lpFake, 6);
  console.log(`  opening price: ${lpFake} fUSDT / ${lpKtb} KTB = ${Number(lpFake) / Number(lpKtb)} U per KTB`);

  const ktbBal: bigint = await ktb.balanceOf(deployer);
  if (ktbBal < ktbAmount) {
    if (!deployerIsOwner) throw new Error(`KTB insufficient and deployer is not owner`);
    const shortfall = ktbAmount - ktbBal;
    await (await ktb.mint(deployer, shortfall)).wait();
    console.log(`  minted ${ethers.formatUnits(shortfall, 18)} KTB for liquidity`);
  }
  const fakeBal2 = (await fakeErc20.balanceOf(deployer)) as bigint;
  if (fakeBal2 < fakeAmount) throw new Error(`fUSDT insufficient for trading pool: have ${fakeBal2} need ${fakeAmount}`);

  await (await ktb.approve(routerAddress, ktbAmount)).wait();
  await (await fakeUsdt.approve(routerAddress, fakeAmount)).wait();
  const tradeTx = await router.addLiquidity(ktbAddress, fakeUsdtAddress, ktbAmount, fakeAmount, 0, 0, '0x000000000000000000000000000000000000dEaD', deadline());
  await tradeTx.wait();
  console.log(`  ok: ${tradeTx.hash}`);

  // ── 5. 注册池子 ──
  log('5', 'Registering pair in KTB...');
  if (deployerIsOwner) {
    if (!(await ktb.isPair(tradePair))) {
      await (await ktb.setPair(tradePair, true)).wait();
      console.log('  registered in KTB');
    }
  } else {
    console.log(`  NOTE: KTB owner is ${tokenConfig.owner}; run setPair from that key`);
  }

  // ── 6. 多签部署 + 注入 ──
  // deployer 余额扣掉 DEPLOYER_KEEP 后平分给各多签，使单一地址持仓都不超过 30%（ave 检测）
  const multisigCount = parseInt(process.env.MULTISIG_COUNT ?? '10', 10);
  const deployerKeep = ethers.parseUnits(process.env.DEPLOYER_KEEP ?? '0', 18);
  const bal: bigint = await ktb.balanceOf(deployer);
  const distributable = bal - deployerKeep;
  if (distributable <= 0n) throw new Error(`nothing to distribute: balance ${ethers.formatUnits(bal, 18)}, keep ${ethers.formatUnits(deployerKeep, 18)}`);
  const each = distributable / BigInt(multisigCount);
  log('6', `Deploying ${multisigCount} multisigs x ${ethers.formatUnits(each, 18)} KTB each (deployer keeps ${ethers.formatUnits(deployerKeep, 18)})...`);
  // 复用逻辑：env 里 MULTISIG_1..N 填了有效地址就直接复用（跳过部署），没填的槽位重新部署。
  // 无论复用还是新部署，都会注入本轮 KTB —— 反复测试时把上轮输出的 MULTISIG_x 抄进 .env 即可省掉一半 gas
  const MultiSig = await ethers.getContractFactory('MultiSigWallet');
  const multisigs: string[] = [];
  for (let i = 0; i < multisigCount; i++) {
    const existing = (process.env[`MULTISIG_${i + 1}`] ?? '').trim();
    let addr: string;
    if (ethers.isAddress(existing)) {
      addr = existing;
      console.log(`  [${i + 1}/${multisigCount}] ${addr} (reused)`);
    } else {
      const wallet = await MultiSig.deploy([deployer], 1);
      await wallet.waitForDeployment();
      addr = await wallet.getAddress();
      console.log(`  [${i + 1}/${multisigCount}] ${addr} (deployed)`);
    }
    await (await ktb.transfer(addr, each)).wait();
    multisigs.push(addr);
    console.log(`    <- ${ethers.formatUnits(each, 18)} KTB`);
  }
  console.log('\n  multisig addresses:');
  multisigs.forEach((a, i) => console.log(`  MULTISIG_${i + 1}=${a}`));

  console.log('\n========== deployment result ==========');
  console.log(`FAKE_USDT_ADDRESS=${fakeUsdtAddress}`);
  console.log(`KTB_ADDRESS=${ktbAddress}`);
  console.log(`KTB_USDT_PAIR=${tradePair}`);
  console.log(`ANCHOR_PAIR=${anchorPair}`);
  console.log('=======================================');
  const balanceAfter = await ethers.provider.getBalance(deployer);
  console.log(`\n总 gas 消耗: ${ethers.formatEther(balanceBefore - balanceAfter)} POL`);
  console.log('后端配置提醒：');
  console.log('  - config 表写入 KTB_TOKEN_ADDRESS / PAIR_USDT_ADDRESS(=FAKE_USDT) / KTB_USDT_PAIR_ADDRESS(=交易池)');
  console.log('  - 全 OTC 架构：池子仅供展示与镜像交易，买卖兑付全部后端管线；假U无任何兑付承诺');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
