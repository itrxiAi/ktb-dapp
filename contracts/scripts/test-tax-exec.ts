// 从非 lpManager 钱包触发 TaxDistributor.execute()
import { ethers } from 'hardhat';
import * as fs from 'fs';

const ERC20 = ['function balanceOf(address) view returns (uint256)'];
const TAXD_ABI = ['function execute() external'];

async function main() {
  const data = JSON.parse(fs.readFileSync('../test-wallets.json', 'utf8'));
  const [deployer] = await ethers.getSigners();
  const user1 = new ethers.Wallet(data.wallets.user1.privateKey, ethers.provider);
  const { KTB, FakeUSDT, RealUSDT, TaxDistributor, Vault } = data._contracts;

  const realUsdt = new ethers.Contract(RealUSDT, ERC20, ethers.provider);
  const ktb = new ethers.Contract(KTB, ERC20, ethers.provider);
  const fmt = (b: bigint, d = 6) => ethers.formatUnits(b, d);

  console.log('执行前: TaxDistributor KTB =', fmt(await ktb.balanceOf(TaxDistributor), 18), '| Vault =', fmt(await realUsdt.balanceOf(Vault)), 'U');

  const taxdAsUser = new ethers.Contract(TaxDistributor, TAXD_ABI, user1);
  const tx = await taxdAsUser.execute();
  const receipt = await tx.wait();
  console.log('execute tx:', receipt?.hash, 'status', receipt?.status);

  // 解析 Distributed 事件
  const iface = new ethers.Interface(['event Distributed(uint256 ktbSold, uint256 usdtReceived, uint256 ecosystemAmount, uint256 designatedAmount, uint256 hotWalletAmount)']);
  for (const log of receipt?.logs ?? []) {
    try {
      const parsed = iface.parseLog({ topics: log.topics as string[], data: log.data });
      if (parsed) {
        console.log('\nDistributed 事件:');
        console.log('  卖出 KTB:', ethers.formatUnits(parsed.args[0], 18));
        console.log('  收到真U:', ethers.formatUnits(parsed.args[1], 6));
        console.log('  ecosystem 25%:', ethers.formatUnits(parsed.args[2], 6));
        console.log('  designated 25%:', ethers.formatUnits(parsed.args[3], 6));
        console.log('  hotWallet 50%:', ethers.formatUnits(parsed.args[4], 6));
      }
    } catch { /* 其他合约的日志 */ }
  }

  const eco = process.env.ECOSYSTEM_WALLET || deployer.address;
  const des = process.env.DESIGNATED_WALLET || deployer.address;
  const hot = process.env.HOT_WALLET || deployer.address;
  console.log('\n分钱地址真U余额:');
  console.log('  ecosystem', eco.slice(0, 13), fmt(await realUsdt.balanceOf(eco)), 'U');
  console.log('  designated', des.slice(0, 13), fmt(await realUsdt.balanceOf(des)), 'U');
  console.log('  hotWallet', hot.slice(0, 13), fmt(await realUsdt.balanceOf(hot)), 'U');
  console.log('  TaxDistributor 残留 KTB:', fmt(await ktb.balanceOf(TaxDistributor), 18));
}

main().catch((e) => { console.error('ERR:', e.message?.slice(0, 300)); process.exitCode = 1; });
