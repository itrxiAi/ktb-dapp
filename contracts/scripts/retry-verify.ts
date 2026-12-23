// 手动补 verify KTB（部署时自动 verify 失败后的重试入口）
// 用法: npm run retry-verify
import { ethers, run } from 'hardhat';
import { ktbConfig, ktbConstructorArgs } from './config';

const KTB_ADDRESS = process.env.KTB_DEPLOYED_ADDRESS ?? '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39';

async function main() {
  const [deployerSigner] = await ethers.getSigners();
  const deployer = deployerSigner.address;
  // 必须复现部署时的构造参数：taxWallet 初始是 deployer 占位（部署后才切到 TaxDistributor）
  if (!process.env.KTB_TAX_WALLET) {
    process.env.KTB_TAX_WALLET = deployer;
  }
  const args = ktbConstructorArgs(ktbConfig(deployer));
  console.log('verifying', KTB_ADDRESS, '...');
  await run('verify:verify', {
    address: KTB_ADDRESS,
    constructorArguments: args,
  });
  console.log('verified ✓');
}

main().catch((e) => {
  console.error('verify failed:', e.message?.slice(0, 500));
  process.exitCode = 1;
});
