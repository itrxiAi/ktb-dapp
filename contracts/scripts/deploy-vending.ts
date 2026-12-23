import { ethers, network } from 'hardhat';

/**
 * 给【现有】主网系统补部署 VendingMachine（真U入口兑换机）。
 * deploy-all.ts 面向完整重部署；这个脚本面向当前已运行的系统增量补装。
 *
 * 用法:
 *   npm run deploy-vending:polygon
 *
 * env 可选:
 *   VENDING_INITIAL_STOCK  初始库存 fUSDT（默认 1000000，mint 免费，库存耗尽会导致买入 revert）
 *   VENDING_MACHINE_ADDRESS 已部署则跳过部署仅补库存
 */
const KTB = '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39';
const FAKE_USDT = '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac';
const REAL_USDT = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
const ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';

async function main() {
  const [deployer] = await ethers.getSigners();
  const balanceBefore = await ethers.provider.getBalance(deployer);
  console.log(`Deployer: ${deployer.address} on ${network.name}`);
  console.log(`Balance: ${ethers.formatEther(balanceBefore)} POL`);

  let vendingAddress = (process.env.VENDING_MACHINE_ADDRESS ?? '').trim();
  if (ethers.isAddress(vendingAddress)) {
    console.log(`VendingMachine: ${vendingAddress} (reused)`);
  } else {
    console.log('Deploying VendingMachine...');
    const VendingMachine = await ethers.getContractFactory('VendingMachine');
    const vending = await VendingMachine.deploy(REAL_USDT, FAKE_USDT, ROUTER, KTB, deployer.address);
    await vending.waitForDeployment();
    vendingAddress = await vending.getAddress();
    console.log(`VendingMachine: ${vendingAddress} (deliberately NOT verified)`);
  }

  // 初始库存：mint fUSDT 进机器（owner = deployer）
  const stock = process.env.VENDING_INITIAL_STOCK ?? '1000000';
  if (stock !== '0') {
    const fakeUsdt = await ethers.getContractAt('FakeUSDT', FAKE_USDT);
    const machineBalance = await fakeUsdt.balanceOf(vendingAddress);
    const target = ethers.parseUnits(stock, 6);
    if (machineBalance < target) {
      const shortfall = target - machineBalance;
      await (await fakeUsdt.mint(vendingAddress, shortfall)).wait();
      console.log(`stocked inventory to ${stock} fUSDT (minted ${ethers.formatUnits(shortfall, 6)})`);
    } else {
      console.log(`inventory already ${ethers.formatUnits(machineBalance, 6)} fUSDT, skip`);
    }
  }

  const balanceAfter = await ethers.provider.getBalance(deployer);
  console.log(`\ngas 消耗: ${ethers.formatEther(balanceBefore - balanceAfter)} POL`);
  console.log(`\nVENDING_MACHINE_ADDRESS=${vendingAddress}`);
  console.log('后端配置提醒：NEXT_PUBLIC_VENDING_MACHINE_ADDRESS 写入 dapp .env');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
