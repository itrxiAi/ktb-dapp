import { ethers, run } from 'hardhat';
import { ktbConfig, ktbConstructorArgs } from './config';

async function main(): Promise<void> {
  const ktbAddress = process.env.KTB_ADDRESS;
  const stakingAddress = process.env.STAKING_ADDRESS;
  if (!ktbAddress || !stakingAddress) {
    throw new Error('Set KTB_ADDRESS and STAKING_ADDRESS');
  }

  const [deployerSigner] = await ethers.getSigners();
  const deployer = await deployerSigner.getAddress();
  const tokenConfig = ktbConfig(deployer);

  await run('verify:verify', {
    address: ktbAddress,
    constructorArguments: ktbConstructorArgs(tokenConfig),
  });
  await run('verify:verify', {
    address: stakingAddress,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
