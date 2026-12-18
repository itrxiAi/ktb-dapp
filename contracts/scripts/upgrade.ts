import { ethers, network, run, upgrades } from 'hardhat';
import { normalizeAddress } from './config';

async function main(): Promise<void> {
  const proxyAddress = process.env.STAKING_ADDRESS
    ? normalizeAddress(process.env.STAKING_ADDRESS, 'STAKING_ADDRESS')
    : undefined;
  if (!proxyAddress) throw new Error('Set STAKING_ADDRESS to the Staking proxy address');

  const contractName = process.env.STAKING_CONTRACT_NAME ?? 'Staking';
  const NextStaking = await ethers.getContractFactory(contractName);

  const callFn = process.env.STAKING_UPGRADE_CALL_FN;
  const callArgs = process.env.STAKING_UPGRADE_CALL_ARGS
    ? (JSON.parse(process.env.STAKING_UPGRADE_CALL_ARGS) as unknown[])
    : [];
  if (!callFn && process.env.STAKING_UPGRADE_CALL_ARGS) {
    throw new Error('STAKING_UPGRADE_CALL_ARGS requires STAKING_UPGRADE_CALL_FN');
  }

  console.log(`Upgrading ${proxyAddress} on ${network.name} using ${contractName} ...`);
  const upgraded = await upgrades.upgradeProxy(
    proxyAddress,
    NextStaking,
    callFn ? { call: { fn: callFn, args: callArgs } } : {},
  );
  await upgraded.waitForDeployment();

  const implementationAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);
  console.log(`Upgrade complete. New implementation: ${implementationAddress}`);

  if (process.env.VERIFY === 'true' && network.name !== 'hardhat') {
    console.log('Waiting before explorer verification ...');
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    await run('verify:verify', {
      address: proxyAddress,
    });
    console.log('Verification submitted');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
