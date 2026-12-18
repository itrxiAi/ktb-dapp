import { expect } from 'chai';
import { ethers, network, upgrades } from 'hardhat';
import { mine, time } from '@nomicfoundation/hardhat-network-helpers';
import type { KTB, Staking } from '../typechain-types';

const QUICKSWAP_FACTORY = '0x5757371414417b8C6CAad45bAeF941aBc7d3Ab32';
const QUICKSWAP_ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';
const POLYGON_USDT = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
const USDT_WHALE = '0x8932fe7726c1ee743f662f485c3e5a5d1d595f71';

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function transfer(address to, uint256 amount) external returns (bool)',
  'function balanceOf(address account) external view returns (uint256)',
];
const FACTORY_ABI = [
  'function createPair(address tokenA, address tokenB) external returns (address pair)',
  'function getPair(address tokenA, address tokenB) external view returns (address pair)',
];
const ROUTER_ABI = [
  'function addLiquidity(address tokenA,address tokenB,uint amountADesired,uint amountBDesired,uint amountAMin,uint amountBMin,address to,uint deadline) external returns (uint amountA,uint amountB,uint liquidity)',
];

const ONE = 10n ** 18n;
const DAY = 24 * 60 * 60;
const APR_1460_BPS = 1_460;
const isFork = process.env.FORK_POLYGON === 'true';
const describeFork = isFork ? describe : describe.skip;

describeFork('Staking fork integration (real QuickSwap V2 on Polygon)', function () {
  this.timeout(180_000);

  it('adds real liquidity, burns through the real pair, and executes a turbo claim', async () => {
    const chain = await ethers.provider.getNetwork();
    expect(chain.chainId).to.equal(31337n);
    expect(await ethers.provider.getCode(QUICKSWAP_FACTORY)).to.not.equal('0x');

    await mine();

    const [owner, alice, taxWallet] = await ethers.getSigners();

    await network.provider.request({ method: 'hardhat_impersonateAccount', params: [USDT_WHALE] });
    await network.provider.send('hardhat_setBalance', [USDT_WHALE, '0x1000000000000000000']);
    const whale = await ethers.getSigner(USDT_WHALE);
    const usdt: any = new ethers.Contract(POLYGON_USDT, ERC20_ABI, whale);
    const usdtSeed = ethers.parseUnits('2000', 6);
    expect(await usdt.balanceOf(USDT_WHALE)).to.be.gte(usdtSeed);
    await usdt.transfer(owner.address, usdtSeed);

    const KTBF = await ethers.getContractFactory('KTB');
    const ktb = (await KTBF.deploy(
      'KTB',
      'KTB',
      1_000_000n,
      owner.address,
      taxWallet.address,
      owner.address,
      owner.address,
      owner.address,
      owner.address,
      1_000n * ONE,
      600,
    )) as unknown as KTB;
    await ktb.waitForDeployment();
    const ktbAddress = await ktb.getAddress();

    const factory = await ethers.getContractAt(FACTORY_ABI, QUICKSWAP_FACTORY, owner);
    await (await factory.createPair(ktbAddress, POLYGON_USDT)).wait();
    const pairAddress = await factory.getPair(ktbAddress, POLYGON_USDT);
    expect(pairAddress).to.not.equal(ethers.ZeroAddress);

    await ktb.connect(owner).setPair(pairAddress, true);

    const StakingF = await ethers.getContractFactory('Staking');
    const staking = (await upgrades.deployProxy(
      StakingF,
      [
        ktbAddress,
        POLYGON_USDT,
        QUICKSWAP_ROUTER,
        pairAddress,
        owner.address,
        [APR_1460_BPS, 0, 0],
        [0, 0, 0],
        10_000,
      ],
      { kind: 'uups' },
    )) as unknown as Staking;
    await staking.waitForDeployment();
    const stakingAddress = await staking.getAddress();
    await ktb.connect(owner).setFeeExempt(stakingAddress, true);

    const router = await ethers.getContractAt(ROUTER_ABI, QUICKSWAP_ROUTER, owner);
    const ktbLiquidity = 100_000n * ONE;
    const usdtLiquidity = ethers.parseUnits('1000', 6);
    await ktb.connect(owner).approve(QUICKSWAP_ROUTER, ktbLiquidity);
    await usdt.connect(owner).approve(QUICKSWAP_ROUTER, usdtLiquidity);
    await router.addLiquidity(
      ktbAddress,
      POLYGON_USDT,
      ktbLiquidity,
      usdtLiquidity,
      0n,
      0n,
      owner.address,
      (await time.latest()) + 600,
    );
    expect(await ktb.balanceOf(pairAddress)).to.be.gte(ktbLiquidity);

    const pairBalanceBeforeBurn = await ktb.balanceOf(pairAddress);
    await ktb.connect(owner).burnFromPair(pairAddress);
    expect(await ktb.balanceOf(pairAddress)).to.be.lt(pairBalanceBeforeBurn);

    const stakeAmount = 10_000n * ONE;
    await ktb.connect(owner).transfer(alice.address, 20_000n * ONE);
    await ktb.connect(alice).approve(stakingAddress, stakeAmount);
    const positionId = await staking.nextPositionId();
    await staking.connect(alice).stake(0, stakeAmount);

    await ktb.connect(owner).approve(stakingAddress, 1_000n * ONE);
    await staking.connect(owner).fundRewards(1_000n * ONE);

    await time.increase(DAY);
    const preview = await staking.previewPosition(positionId);
    expect(preview.currentUnclaimedReward).to.be.gt(ONE);

    const rewardAmount = ONE;
    const usdtIn = ethers.parseUnits('0.2', 6);
    await usdt.connect(owner).transfer(alice.address, usdtIn);
    await usdt.connect(alice).approve(stakingAddress, usdtIn);

    const ktbBeforeClaim = await ktb.balanceOf(alice.address);
    const lockIndex = await staking.connect(alice).claimReward.staticCall(
      positionId,
      rewardAmount,
      usdtIn,
      rewardAmount,
      (await time.latest()) + 600,
    );
    await staking.connect(alice).claimReward(
      positionId,
      rewardAmount,
      usdtIn,
      rewardAmount,
      (await time.latest()) + 600,
    );

    expect(await ktb.balanceOf(alice.address)).to.equal(ktbBeforeClaim + rewardAmount);
    const lock = await staking.getTurboLock(alice.address, lockIndex);
    expect(lock.amount >= rewardAmount).to.equal(true);
    expect(lock.unlockTime).to.be.gt(BigInt(await time.latest()));
  });
});
