import { ethers, network, run, upgrades } from 'hardhat';
import { ktbConfig, ktbConstructorArgs, optionalEnvAddress, stakingConfig, stakingInitializerArgs } from './config';

const FACTORY_ABI = [
  'function getPair(address tokenA, address tokenB) external view returns (address pair)',
  'function createPair(address tokenA, address tokenB) external returns (address pair)',
];

async function main(): Promise<void> {
  const [deployerSigner] = await ethers.getSigners();
  const deployer = await deployerSigner.getAddress();
  console.log(`Deployer: ${deployer} on ${network.name}`);
  console.log(`Balance:  ${ethers.formatEther(await ethers.provider.getBalance(deployer))} POL`);

  const tokenConfig = ktbConfig(deployer);
  const stakeConfig = stakingConfig(deployer);
  const configuredPair = process.env.KTB_USDT_PAIR ?? '';
  const createPair = process.env.CREATE_PAIR === 'true';
  if (!configuredPair && !createPair) {
    throw new Error('Set KTB_USDT_PAIR or CREATE_PAIR=true before deploying');
  }
  if (createPair) {
    const factoryAddress = process.env.QUICKSWAP_FACTORY;
    if (!factoryAddress) throw new Error('CREATE_PAIR=true requires QUICKSWAP_FACTORY');
    if ((await ethers.provider.getCode(factoryAddress)) === '0x') {
      throw new Error(`QUICKSWAP_FACTORY has no code on ${network.name}: ${factoryAddress}`);
    }
  }

  const KTB = await ethers.getContractFactory('KTB');
  const ktb = await KTB.deploy(
    tokenConfig.name,
    tokenConfig.symbol,
    tokenConfig.initialSupply,
    tokenConfig.initialHolder,
    tokenConfig.taxWallet,
    tokenConfig.hotWallet,
    tokenConfig.treasury,
    tokenConfig.owner,
    tokenConfig.burner,
    tokenConfig.poolFloor,
    tokenConfig.sellTaxBps,
  );
  await ktb.waitForDeployment();
  const ktbAddress = await ktb.getAddress();
  console.log(`KTB deployed at:     ${ktbAddress}`);

  let pairAddress = configuredPair ? ethers.getAddress(configuredPair) : '';
  if (!pairAddress && createPair) {
    const factoryAddress = process.env.QUICKSWAP_FACTORY;
    if (!factoryAddress) throw new Error('CREATE_PAIR=true requires QUICKSWAP_FACTORY');
    const factory = new ethers.Contract(factoryAddress, FACTORY_ABI, deployerSigner);
    pairAddress = await factory.getPair(ktbAddress, stakeConfig.usdt);
    if (pairAddress === ethers.ZeroAddress) {
      const tx = await factory.createPair(ktbAddress, stakeConfig.usdt);
      await tx.wait();
      pairAddress = await factory.getPair(ktbAddress, stakeConfig.usdt);
      console.log(`Pair created at:     ${pairAddress} (${tx.hash})`);
    }
  }

  if (!pairAddress) {
    throw new Error('Unable to resolve KTB/USDT pair');
  }

  const Staking = await ethers.getContractFactory('Staking');
  const staking = await upgrades.deployProxy(
    Staking,
    stakingInitializerArgs(ktbAddress, pairAddress, stakeConfig),
    { kind: 'uups' },
  );
  await staking.waitForDeployment();
  const stakingAddress = await staking.getAddress();
  const stakingImplementationAddress = await upgrades.erc1967.getImplementationAddress(stakingAddress);
  console.log(`Staking proxy deployed at:        ${stakingAddress}`);
  console.log(`Staking implementation deployed:  ${stakingImplementationAddress}`);
  console.log(`Deploy block:                     ${await ethers.provider.getBlockNumber()}`);

  if (tokenConfig.owner.toLowerCase() === deployer.toLowerCase()) {
    await (await ktb.setFeeExempt(stakingAddress, true)).wait();
    console.log('Staking added to KTB fee-exempt list');

    if (pairAddress) {
      const alreadyRegistered = await ktb.isPair(pairAddress);
      if (!alreadyRegistered) {
        await (await ktb.setPair(pairAddress, true)).wait();
        console.log(`Pair registered:     ${pairAddress}`);
      }
    }
  } else {
    console.log(`NOTE: KTB owner is ${tokenConfig.owner}; run fee-exempt/pair registration from that key.`);
  }

  console.log('\n========== deployment result ==========');
  console.log(`KTB_ADDRESS=${ktbAddress}`);
  console.log(`STAKING_ADDRESS=${stakingAddress}`);
  console.log(`STAKING_IMPLEMENTATION_ADDRESS=${stakingImplementationAddress}`);
  if (pairAddress) console.log(`KTB_USDT_PAIR=${pairAddress}`);
  console.log('=======================================');

  if (process.env.VERIFY === 'true' && network.name !== 'hardhat') {
    console.log('Waiting before explorer verification ...');
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    await run('verify:verify', {
      address: ktbAddress,
      constructorArguments: ktbConstructorArgs(tokenConfig),
    });
    await run('verify:verify', {
      address: stakingAddress,
    });
    console.log('Verification submitted');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
