// 卖出+税收+兑付 端到端测试
// 1. deployer 注资 Vault 0.45 真U  2. user1 卖 0.2 KTB  3. 检查三方余额  4. 调低阈值执行 TaxDistributor
import { ethers } from 'hardhat';
import * as fs from 'fs';

const ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';
const ERC20 = [
  'function approve(address,uint256) external returns (bool)',
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address,uint256) external returns (bool)',
  'function allowance(address,address) view returns (uint256)',
];
const ROUTER_ABI = [
  'function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint amountIn,uint amountOutMin,address[] calldata path,address to,uint deadline) external',
];
const TAXD_ABI = [
  'function execute() external',
  'function setMinExecuteUsdt(uint256) external',
  'function minExecuteUsdt() view returns (uint256)',
];

async function main() {
  const data = JSON.parse(fs.readFileSync('../test-wallets.json', 'utf8'));
  const [deployer] = await ethers.getSigners();
  const user1 = new ethers.Wallet(data.wallets.user1.privateKey, ethers.provider);
  const { KTB, FakeUSDT, Vault, RealUSDT, TaxDistributor } = data._contracts;

  const ktb = new ethers.Contract(KTB, ERC20, deployer);
  const fusdt = new ethers.Contract(FakeUSDT, ERC20, ethers.provider);
  const realUsdt = new ethers.Contract(RealUSDT, ERC20, deployer);
  const taxd = new ethers.Contract(TaxDistributor, TAXD_ABI, deployer);

  const fmt = (b: bigint, d = 6) => ethers.formatUnits(b, d);
  const snapshot = async (label: string) => {
    const [u1Fusdt, u1Real, u1Ktb, taxKtb, vaultReal] = await Promise.all([
      fusdt.balanceOf(user1.address), realUsdt.balanceOf(user1.address),
      new ethers.Contract(KTB, ERC20, ethers.provider).balanceOf(user1.address),
      new ethers.Contract(KTB, ERC20, ethers.provider).balanceOf(TaxDistributor),
      realUsdt.balanceOf(Vault),
    ]);
    console.log(`  [${label}] user1: ${fmt(u1Ktb, 18)} KTB | ${fmt(u1Fusdt)} fUSDT | ${fmt(u1Real)} 真USDT || TaxDistributor: ${fmt(taxKtb, 18)} KTB | Vault: ${fmt(vaultReal)} U`);
    return { u1Fusdt, u1Real, u1Ktb, taxKtb, vaultReal };
  };

  console.log('[1] 检查 Vault 水量...');
  const vaultBal = await realUsdt.balanceOf(Vault);
  const need = 450000n; // 0.45 U
  if (vaultBal < need) {
    const deficit = need - vaultBal;
    await (await realUsdt.transfer(Vault, deficit)).wait();
    console.log(`  补充 ${ethers.formatUnits(deficit, 6)} U`);
  } else {
    console.log(`  Vault 已有 ${ethers.formatUnits(vaultBal, 6)} U，跳过`);
  }

  await snapshot('卖出前');

  console.log('\n[2] user1 卖出 0.2 KTB...');
  const sellAmount = ethers.parseUnits('0.2', 18);
  const ktbAsUser = new ethers.Contract(KTB, ERC20, user1);
  await (await ktbAsUser.approve(ROUTER, sellAmount)).wait();
  const routerAsUser = new ethers.Contract(ROUTER, ROUTER_ABI, user1);
  const deadline = Math.floor(Date.now() / 1000) + 600;
  const tx = await routerAsUser.swapExactTokensForTokensSupportingFeeOnTransferTokens(
    sellAmount, 0, [KTB, FakeUSDT], user1.address, deadline,
  );
  const receipt = await tx.wait();
  console.log('  swap tx:', receipt?.hash.slice(0, 20) + '… status', receipt?.status);

  await snapshot('卖出后');

  console.log('\n[3] 调低执行阈值并执行 TaxDistributor...');
  await (await taxd.setMinExecuteUsdt(1)).wait(); // 1 wei，确保能执行
  await (await taxd.execute()).wait();
  console.log('  execute ok');
  await snapshot('执行后');

  // 分钱地址到账情况
  const eco = process.env.ECOSYSTEM_WALLET ?? deployer.address;
  const des = process.env.DESIGNATED_WALLET ?? deployer.address;
  const hot = process.env.HOT_WALLET ?? deployer.address;
  console.log('\n[4] 分钱地址真U余额:');
  for (const [label, addr] of [['ecosystem 25%', eco], ['designated 25%', des], ['hot 50%', hot]] as const) {
    console.log(`  ${label} ${addr.slice(0, 12)}…: ${fmt(await realUsdt.balanceOf(addr))} U`);
  }
}

main().catch((e) => { console.error('ERR:', e.message?.slice(0, 400)); process.exitCode = 1; });
