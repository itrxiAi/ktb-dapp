// 测试注资脚本：deployer 出资给 test-wallets.json 的钱包充 POL + mint fUSDT/KTB
// 用法: cd contracts && npx hardhat run --network polygon scripts/fund-test-wallets.ts
import { ethers } from 'hardhat';
import * as fs from 'fs';

const ERC20MINT_ABI = [
  'function mint(address to, uint256 amount) external',
  'function transfer(address to, uint256 amount) external returns (bool)',
  'function balanceOf(address) view returns (uint256)',
];

async function main() {
  const data = JSON.parse(fs.readFileSync('../test-wallets.json', 'utf8'));
  const [deployer] = await ethers.getSigners();
  console.log('deployer:', deployer.address);

  const fusdt = new ethers.Contract(data._contracts.FakeUSDT, ERC20MINT_ABI, deployer);
  const ktb = new ethers.Contract(data._contracts.KTB, ERC20MINT_ABI, deployer);

  const keeper = '0x2Ba73B360Ec5Cb3c5A5416F82ea3c661eAdbb3eE';
  const roles = Object.keys(data.wallets) as string[];

  // 1. POL gas：每个测试钱包 0.2，keeper 0.5
  console.log('\n[1] 分发 POL gas...');
  for (const role of roles) {
    const addr = data.wallets[role].address;
    const tx = await deployer.sendTransaction({ to: addr, value: ethers.parseEther('0.2') });
    await tx.wait();
    console.log(`  ${role} +0.2 POL`);
  }
  await (await deployer.sendTransaction({ to: keeper, value: ethers.parseEther('0.5') })).wait();
  console.log('  keeper +0.5 POL');

  // 2. fUSDT：user1-8 各 2000（买节点用，mint 零成本）；keeper 10000（提现库存）
  console.log('\n[2] mint fUSDT...');
  for (const role of roles.filter((r) => r.startsWith('user'))) {
    await (await fusdt.mint(data.wallets[role].address, ethers.parseUnits('2000', 6))).wait();
    console.log(`  ${role} +2000 fUSDT`);
  }
  await (await fusdt.mint(keeper, ethers.parseUnits('10000', 6))).wait();
  console.log('  keeper +10000 fUSDT（提现库存）');

  // 3. KTB：keeper 10 万（提现库存）
  console.log('\n[3] mint KTB 给 keeper（提现库存）...');
  await (await ktb.mint(keeper, ethers.parseUnits('100000', 18))).wait();
  console.log('  keeper +100000 KTB');

  console.log('\n注资完成');
  console.log('deployer 剩余 POL:', ethers.formatEther(await ethers.provider.getBalance(deployer.address)));
}

main().catch((e) => {
  console.error(e.message?.slice(0, 300));
  process.exitCode = 1;
});
