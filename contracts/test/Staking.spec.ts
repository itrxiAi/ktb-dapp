import { expect } from 'chai';
import { ethers, upgrades } from 'hardhat';
import { time } from '@nomicfoundation/hardhat-network-helpers';
import { KTB, MockERC20, MockPair, MockTurboRouter, Staking, StakingV2 } from '../typechain-types';

const ONE = 10n ** 18n;
const PERIOD = 6n * 60n * 60n;
const DAY = 24n * 60n * 60n;
const BPS_DENOMINATOR = 10_000n;
const PERIODS_PER_YEAR = 1_460n;

const FLEXIBLE = 0;
const FIXED_180 = 1;
const FIXED_360 = 2;
const APR_1460_BPS = 1_460;
const STAKE_AMOUNT = 10_000n * ONE;

function expectedAccrued(interestBaseStart: bigint, periods: number, aprBps: number): bigint {
  let interestBase = interestBaseStart;
  let accrued = 0n;
  for (let i = 0; i < periods; i++) {
    const gain = (interestBase * BigInt(aprBps)) / (BPS_DENOMINATOR * PERIODS_PER_YEAR);
    accrued += gain;
    interestBase += gain;
  }
  return accrued;
}

describe('Staking (lazy accrual + fixed release + turbo)', () => {
  let ktb: KTB;
  let usdt: MockERC20;
  let router: MockTurboRouter;
  let pair: MockPair;
  let staking: Staking;
  let stakingAddr: string;
  let routerAddr: string;
  let owner: any, alice: any, bob: any, taxWallet: any, hot: any, treasury: any;

  beforeEach(async () => {
    [owner, alice, bob, taxWallet, hot, treasury] = await ethers.getSigners();

    const KTBF = await ethers.getContractFactory('KTB');
    ktb = (await KTBF.deploy(
      'KTB',
      'KTB',
      210_000_000n,
      treasury.address,
      taxWallet.address,
      hot.address,
      treasury.address,
      owner.address,
      owner.address,
      1_000n,
      600,
    )) as unknown as KTB;
    await ktb.waitForDeployment();

    const USDTF = await ethers.getContractFactory('MockERC20');
    usdt = (await USDTF.deploy(
      'Tether USD',
      'USDT',
      18,
      1_000_000n * ONE,
      treasury.address,
    )) as unknown as MockERC20;
    await usdt.waitForDeployment();

    const FactoryF = await ethers.getContractFactory('MockTurboFactory');
    const factory = await FactoryF.deploy();
    await factory.waitForDeployment();

    const RouterF = await ethers.getContractFactory('MockTurboRouter');
    router = (await RouterF.deploy(await factory.getAddress())) as unknown as MockTurboRouter;
    await router.waitForDeployment();
    routerAddr = await router.getAddress();

    const PairF = await ethers.getContractFactory('MockPair');
    const liquidityPair = await PairF.deploy();
    await liquidityPair.waitForDeployment();
    await factory.setPair(await usdt.getAddress(), await ktb.getAddress(), await liquidityPair.getAddress());

    const StakingF = await ethers.getContractFactory('Staking');
    staking = (await upgrades.deployProxy(
      StakingF,
      [
        await ktb.getAddress(),
        await usdt.getAddress(),
        routerAddr,
        await liquidityPair.getAddress(),
        owner.address,
        [APR_1460_BPS, APR_1460_BPS, APR_1460_BPS],
        [0, 0, 0],
        10_000,
      ],
      { kind: 'uups' },
    )) as unknown as Staking;
    await staking.waitForDeployment();
    stakingAddr = await staking.getAddress();

    await ktb.connect(owner).setFeeExempt(stakingAddr, true);

    await ktb.connect(treasury).transfer(alice.address, 100_000n * ONE);
    await ktb.connect(treasury).transfer(bob.address, 20_000n * ONE);
    await ktb.connect(treasury).transfer(routerAddr, 20_000n * ONE);
    await usdt.connect(treasury).transfer(alice.address, 100_000n * ONE);
    await usdt.connect(treasury).transfer(bob.address, 10_000n * ONE);
  });

  async function stakeAs(signer: any, stakeType: number, amount: bigint): Promise<bigint> {
    const positionId = await staking.nextPositionId();
    await ktb.connect(signer).approve(stakingAddr, amount);
    await staking.connect(signer).stake(stakeType, amount);
    return positionId;
  }

  async function fundRewards(amount: bigint) {
    await ktb.connect(treasury).approve(stakingAddr, amount);
    await staking.connect(treasury).fundRewards(amount);
  }

  async function approveUsdt(signer: any, amount: bigint) {
    await usdt.connect(signer).approve(stakingAddr, amount);
  }

  describe('staking and lazy accrual', () => {
    it('creates an internal position and keeps principal accounting separate', async () => {
      await fundRewards(100n * ONE);
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);

      const pos = await staking.positions(positionId);
      expect(pos.owner).to.equal(alice.address);
      expect(pos.stakeType).to.equal(FLEXIBLE);
      expect(pos.principal).to.equal(STAKE_AMOUNT);
      expect(pos.initialPrincipal).to.equal(STAKE_AMOUNT);
      expect(pos.unclaimedReward).to.equal(0n);
      expect(pos.closed).to.equal(false);

      expect(await staking.totalStakedPrincipal()).to.equal(STAKE_AMOUNT);
      expect(await staking.rewardPool()).to.equal(100n * ONE);
      expect(await ktb.balanceOf(stakingAddr)).to.equal(STAKE_AMOUNT + 100n * ONE);
      expect((await staking.positionsOfOwner(alice.address))[0]).to.equal(positionId);
    });

    it('accrues multiple completed 6h periods lazily with per-period compounding', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(2n * PERIOD));

      const preview = await staking.previewPosition(positionId);
      const expected = expectedAccrued(STAKE_AMOUNT, 2, APR_1460_BPS);
      expect(preview.accruedSinceLastSettlement).to.equal(expected);
      expect(preview.currentUnclaimedReward).to.equal(expected);
      expect(expected).to.equal(2_000_100_000_000_000_000n); // 2.0001 KTB, not simple-interest 2 KTB
    });

    it('writes lazy accrual to storage on a user operation and emits RewardAccrued', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(4n * PERIOD));
      const expected = expectedAccrued(STAKE_AMOUNT, 4, APR_1460_BPS);

      await expect(staking.connect(alice).activate(positionId))
        .to.emit(staking, 'RewardAccrued')
        .withArgs(positionId, alice.address, 4n, expected, expected)
        .and.to.emit(staking, 'Activated');

      const pos = await staking.positions(positionId);
      expect(pos.unclaimedReward).to.equal(expected);
      expect(pos.principal).to.equal(STAKE_AMOUNT);
    });

    it('uses base + bonus APR and owner can update rate parameters', async () => {
      await staking.connect(owner).setBonusAprBps(FLEXIBLE, 1_460);
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(PERIOD));

      const preview = await staking.previewPosition(positionId);
      expect(preview.accruedSinceLastSettlement).to.equal(
        expectedAccrued(STAKE_AMOUNT, 1, APR_1460_BPS * 2),
      );

      await expect(staking.connect(owner).setBaseAprBps(FLEXIBLE, 2_000))
        .to.emit(staking, 'BaseAprUpdated')
        .withArgs(FLEXIBLE, APR_1460_BPS, 2_000);
      await expect(staking.connect(alice).setBaseAprBps(FLEXIBLE, 1)).to.be.revertedWithCustomError(
        staking,
        'OwnableUnauthorizedAccount',
      );
    });
  });

  describe('flexible activation, cooldown and redemption window', () => {
    it('activate is a marker only: before 24h reverts, after 24h succeeds once', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await expect(staking.connect(alice).activate(positionId)).to.be.revertedWithCustomError(
        staking,
        'CooldownNotElapsed',
      );

      await time.increase(Number(DAY));
      await expect(staking.connect(alice).activate(positionId)).to.emit(staking, 'Activated');
      const pos = await staking.positions(positionId);
      expect(pos.activatedAt).to.be.gt(0n);

      await expect(staking.connect(alice).activate(positionId)).to.be.revertedWithCustomError(
        staking,
        'AlreadyActivated',
      );
    });

    it('fixed positions cannot use flexible activation', async () => {
      const positionId = await stakeAs(alice, FIXED_180, 1_000n * ONE);
      await time.increase(Number(DAY));
      await expect(staking.connect(alice).activate(positionId)).to.be.revertedWithCustomError(
        staking,
        'NotFlexiblePosition',
      );
    });

    it('rejects redemption before 24h and redeems full principal at the 24h boundary', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await expect(
        staking.connect(alice).redeemPrincipal(positionId, STAKE_AMOUNT),
      ).to.be.revertedWithCustomError(staking, 'CooldownNotElapsed');

      await time.increase(Number(DAY));
      const before = await ktb.balanceOf(alice.address);
      await expect(staking.connect(alice).redeemPrincipal(positionId, STAKE_AMOUNT))
        .to.emit(staking, 'PrincipalRedeemed')
        .withArgs(positionId, alice.address, STAKE_AMOUNT, 0n);
      expect(await ktb.balanceOf(alice.address)).to.equal(before + STAKE_AMOUNT);
    });

    it('allows partial flexible redemption after cooldown and keeps the remainder active', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(DAY));
      const partial = 1_000n * ONE;

      await staking.connect(alice).redeemPrincipal(positionId, partial);
      const pos = await staking.positions(positionId);
      expect(pos.principal).to.equal(STAKE_AMOUNT - partial);
      expect(pos.closed).to.equal(false);

      await time.increase(Number(PERIOD));
      const preview = await staking.previewPosition(positionId);
      expect(preview.accruedSinceLastSettlement).to.equal(
        expectedAccrued(pos.principal + pos.unclaimedReward, 1, APR_1460_BPS),
      );
    });

    it('24h-30h redemption keeps completed-period rewards and unclaimed rewards keep compounding', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(29n * 60n * 60n));

      const beforeRedeem = await staking.previewPosition(positionId);
      expect(beforeRedeem.settledPeriods).to.equal(4n);
      const expected = expectedAccrued(STAKE_AMOUNT, 4, APR_1460_BPS);
      expect(beforeRedeem.currentUnclaimedReward).to.equal(expected);

      await staking.connect(alice).redeemPrincipal(positionId, STAKE_AMOUNT);
      await time.increase(Number(2n * 60n * 60n));

      const afterExit = await staking.previewPosition(positionId);
      expect(afterExit.currentUnclaimedReward).to.be.gt(expected);

      await time.increase(Number(5n * 60n * 60n));
      const later = await staking.previewPosition(positionId);
      expect(later.currentUnclaimedReward).to.be.gt(afterExit.currentUnclaimedReward);
    });

    it('at 30h the fifth completed period is included normally', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(30n * 60n * 60n));
      const preview = await staking.previewPosition(positionId);
      expect(preview.settledPeriods).to.equal(5n);
      expect(preview.currentUnclaimedReward).to.equal(expectedAccrued(STAKE_AMOUNT, 5, APR_1460_BPS));
    });
  });

  describe('fixed-term release and maturity', () => {
    it('releases FIXED_180 principal linearly and forbids unreleased redemption', async () => {
      const amount = 7_200n * ONE;
      const positionId = await stakeAs(alice, FIXED_180, amount);

      await expect(staking.connect(alice).redeemPrincipal(positionId, 1n)).to.be.revertedWithCustomError(
        staking,
        'ExceedsRedeemable',
      );

      await time.increase(Number(DAY)); // 4 of 720 periods: 7200 * 4/720 = 40
      let preview = await staking.previewPosition(positionId);
      expect(preview.redeemableNow).to.equal(40n * ONE);

      await expect(
        staking.connect(alice).redeemPrincipal(positionId, 41n * ONE),
      ).to.be.revertedWithCustomError(staking, 'ExceedsRedeemable');

      await staking.connect(alice).redeemPrincipal(positionId, 40n * ONE);
      let pos = await staking.positions(positionId);
      expect(pos.principal).to.equal(7_160n * ONE);
      expect(pos.redeemablePrincipal).to.equal(0n);

      await time.increase(Number(PERIOD));
      preview = await staking.previewPosition(positionId);
      expect(preview.redeemableNow).to.equal(10n * ONE);
    });

    it('released-but-unredeemed principal keeps earning; redeemed principal stops earning', async () => {
      const amount = 7_200n * ONE;
      const positionId = await stakeAs(alice, FIXED_180, amount);
      await time.increase(Number(DAY));

      const beforeRedeem = await staking.previewPosition(positionId);
      expect(beforeRedeem.currentUnclaimedReward).to.be.gt(0n);

      await staking.connect(alice).redeemPrincipal(positionId, 40n * ONE);
      const settled = await staking.positions(positionId);
      await time.increase(Number(PERIOD));

      const preview = await staking.previewPosition(positionId);
      const expected = expectedAccrued(
        settled.principal + settled.unclaimedReward,
        1,
        APR_1460_BPS,
      );
      expect(preview.accruedSinceLastSettlement).to.equal(expected);
      expect(settled.principal).to.equal(7_160n * ONE);
    });

    it('stops interest at FIXED_180 maturity but releases all principal', async () => {
      const amount = 7_200n * ONE;
      const positionId = await stakeAs(alice, FIXED_180, amount);
      await time.increase(Number(180n * DAY));

      const atMaturity = await staking.previewPosition(positionId);
      expect(atMaturity.settledPeriods).to.equal(720n);
      expect(atMaturity.redeemableNow).to.equal(amount);

      const dustRedemption = 1n;
      await staking.connect(alice).redeemPrincipal(positionId, dustRedemption);
      const settledAtMaturity = await staking.positions(positionId);

      await time.increase(Number(DAY));
      const afterMaturity = await staking.previewPosition(positionId);
      expect(afterMaturity.currentUnclaimedReward).to.equal(settledAtMaturity.unclaimedReward);
      expect(afterMaturity.accruedSinceLastSettlement).to.equal(0n);
      expect(afterMaturity.redeemableNow).to.equal(amount - dustRedemption);
    });

    it('FIXED_360 uses 1440 release/interest periods', async () => {
      const amount = 14_400n * ONE;
      const positionId = await stakeAs(alice, FIXED_360, amount);
      await time.increase(Number(360n * DAY));

      const preview = await staking.previewPosition(positionId);
      expect(preview.settledPeriods).to.equal(1_440n);
      expect(preview.redeemableNow).to.equal(amount);
    });
  });

  describe('position transfer', () => {
    it('transfers flexible position ownership together with unclaimed rewards', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(2n * PERIOD));

      await expect(staking.connect(alice).transferPosition(positionId, bob.address))
        .to.emit(staking, 'PositionTransferred')
        .withArgs(positionId, alice.address, bob.address);

      const pos = await staking.positions(positionId);
      expect(pos.owner).to.equal(bob.address);
      expect(pos.unclaimedReward).to.equal(expectedAccrued(STAKE_AMOUNT, 2, APR_1460_BPS));
      expect((await staking.positionsOfOwner(alice.address)).length).to.equal(0);
      expect((await staking.positionsOfOwner(bob.address))[0]).to.equal(positionId);

      await expect(
        staking.connect(alice).redeemPrincipal(positionId, STAKE_AMOUNT),
      ).to.be.revertedWithCustomError(staking, 'NotPositionOwner');
    });

    it('rejects fixed-position transfer', async () => {
      const positionId = await stakeAs(alice, FIXED_180, 1_000n * ONE);
      await expect(
        staking.connect(alice).transferPosition(positionId, bob.address),
      ).to.be.revertedWithCustomError(staking, 'FixedPositionNotTransferable');
    });
  });

  describe('reward funding', () => {
    it('fundRewards increases rewardPool and direct transfers can be synced', async () => {
      await fundRewards(100n * ONE);
      expect(await staking.rewardPool()).to.equal(100n * ONE);

      await ktb.connect(treasury).transfer(stakingAddr, 50n * ONE);
      await expect(staking.syncRewardPool())
        .to.emit(staking, 'RewardsFunded')
        .withArgs(ethers.ZeroAddress, 50n * ONE, 150n * ONE);
      expect(await staking.rewardPool()).to.equal(150n * ONE);
    });

    it('claiming with insufficient reward pool reverts with a custom error', async () => {
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(DAY));
      await approveUsdt(alice, 10n * ONE);

      await expect(
        staking.connect(alice).claimReward(positionId, 1n * ONE, 1n * ONE, 0n, (await time.latest()) + 100),
      ).to.be.revertedWithCustomError(staking, 'InsufficientRewardPool');
    });
  });

  describe('turbo reward claim', () => {
    async function accruedPosition(): Promise<bigint> {
      await fundRewards(100n * ONE);
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(DAY));
      await approveUsdt(alice, 100n * ONE);
      return positionId;
    }

    it('runs the full turbo flow: reward arrives immediately, bought KTB locks 24h', async () => {
      const positionId = await accruedPosition();
      const rewardAmount = 2n * ONE;
      const aliceBefore = await ktb.balanceOf(alice.address);

      await expect(
        staking.connect(alice).claimReward(
          positionId,
          rewardAmount,
          rewardAmount,
          rewardAmount,
          (await time.latest()) + 100,
        ),
      ).to.emit(staking, 'TurboBought').and.to.emit(staking, 'RewardClaimed');

      expect(await ktb.balanceOf(alice.address)).to.equal(aliceBefore + rewardAmount);
      expect(await staking.rewardPool()).to.equal(98n * ONE);
      expect(await staking.totalTurboLocked()).to.equal(rewardAmount);

      const locks = await staking.turboLocksOf(alice.address);
      expect(locks.length).to.equal(1);
      expect(locks[0].amount).to.equal(rewardAmount);
      expect(locks[0].withdrawn).to.equal(false);
      expect(locks[0].unlockTime).to.be.gt(BigInt(await time.latest()));

      await expect(staking.connect(alice).withdrawTurbo(0)).to.be.revertedWithCustomError(
        staking,
        'TurboLockStillLocked',
      );

      await time.increase(Number(DAY));
      const beforeWithdraw = await ktb.balanceOf(alice.address);
      await expect(staking.connect(alice).withdrawTurbo(0))
        .to.emit(staking, 'TurboWithdrawn')
        .withArgs(alice.address, 0n, rewardAmount);
      expect(await ktb.balanceOf(alice.address)).to.equal(beforeWithdraw + rewardAmount);
      expect(await staking.totalTurboLocked()).to.equal(0n);
    });

    it('locks the actual bought amount when output exceeds the 1:1 requirement', async () => {
      const positionId = await accruedPosition();
      await router.setOutputRateBps(15_000); // 1.5 KTB out per unit in this mock
      const rewardAmount = 2n * ONE;

      await staking.connect(alice).claimReward(
        positionId,
        rewardAmount,
        rewardAmount,
        0n,
        (await time.latest()) + 100,
      );

      const lock = await staking.getTurboLock(alice.address, 0);
      expect(lock.amount).to.equal(3n * ONE);
      expect(await staking.totalTurboLocked()).to.equal(3n * ONE);
    });

    it('reverts if actual bought amount is below the configured ratio', async () => {
      const positionId = await accruedPosition();
      await router.setOutputRateBps(5_000);

      await expect(
        staking.connect(alice).claimReward(
          positionId,
          2n * ONE,
          2n * ONE,
          0n,
          (await time.latest()) + 100,
        ),
      ).to.be.revertedWithCustomError(staking, 'TurboBuyInsufficient');
    });

    it('reverts turbo claim when configured pair does not match router factory pair', async () => {
      const positionId = await accruedPosition();
      const factory = await ethers.getContractAt('MockTurboFactory', await router.factory());
      await factory.setPair(await usdt.getAddress(), await ktb.getAddress(), bob.address);

      await expect(
        staking.connect(alice).claimReward(
          positionId,
          1n * ONE,
          1n * ONE,
          0n,
          (await time.latest()) + 100,
        ),
      ).to.be.revertedWithCustomError(staking, 'PairMismatch');
    });

    it('rejects reward claims above the accrued amount', async () => {
      const positionId = await accruedPosition();
      const posPreview = await staking.previewPosition(positionId);
      const tooMuch = posPreview.currentUnclaimedReward + 1n;

      await expect(
        staking.connect(alice).claimReward(
          positionId,
          tooMuch,
          tooMuch,
          0n,
          (await time.latest()) + 100,
        ),
      ).to.be.revertedWithCustomError(staking, 'InsufficientReward');
    });

    it('closes a position only after all principal is redeemed and all rewards are claimed', async () => {
      const positionId = await accruedPosition();
      await staking.connect(alice).redeemPrincipal(positionId, STAKE_AMOUNT);

      const posAfterRedeem = await staking.positions(positionId);
      expect(posAfterRedeem.closed).to.equal(false);
      const reward = posAfterRedeem.unclaimedReward;
      expect(reward).to.be.gt(0n);

      await staking.connect(alice).claimReward(
        positionId,
        reward,
        reward + 1n * ONE,
        0n,
        (await time.latest()) + 100,
      );

      const pos = await staking.positions(positionId);
      expect(pos.principal).to.equal(0n);
      expect(pos.unclaimedReward).to.equal(0n);
      expect(pos.closed).to.equal(true);
    });
  });

  describe('UUPS upgradeability', () => {
    it('owner can upgrade the implementation and preserves position/reward state', async () => {
      await fundRewards(100n * ONE);
      const positionId = await stakeAs(alice, FLEXIBLE, STAKE_AMOUNT);
      await time.increase(Number(DAY));
      await staking.connect(alice).activate(positionId);

      const positionBefore = await staking.positions(positionId);
      expect(positionBefore.unclaimedReward).to.be.gt(0n);
      const implementationBefore = await upgrades.erc1967.getImplementationAddress(stakingAddr);

      const StakingV2F = await ethers.getContractFactory('StakingV2');
      const upgraded = (await upgrades.upgradeProxy(stakingAddr, StakingV2F, {
        unsafeAllow: ['missing-initializer'],
      })) as unknown as StakingV2;
      const implementationAfter = await upgrades.erc1967.getImplementationAddress(stakingAddr);

      expect(implementationAfter).to.not.equal(implementationBefore);
      expect(await upgraded.stakingImplementationVersion()).to.equal(2n);
      expect(await upgraded.owner()).to.equal(owner.address);
      expect(await upgraded.totalStakedPrincipal()).to.equal(STAKE_AMOUNT);

      const positionAfter = await upgraded.positions(positionId);
      expect(positionAfter.owner).to.equal(positionBefore.owner);
      expect(positionAfter.principal).to.equal(positionBefore.principal);
      expect(positionAfter.unclaimedReward).to.equal(positionBefore.unclaimedReward);
      expect(positionAfter.lastSettledPeriod).to.equal(positionBefore.lastSettledPeriod);

      await upgraded.connect(alice).redeemPrincipal(positionId, ONE);
      expect((await upgraded.positions(positionId)).principal).to.equal(STAKE_AMOUNT - ONE);
    });

    it('non-owner cannot upgrade the proxy', async () => {
      const StakingV2F = await ethers.getContractFactory('StakingV2');
      const implementation = await StakingV2F.deploy();
      await implementation.waitForDeployment();

      await expect(
        staking.connect(alice).upgradeToAndCall(await implementation.getAddress(), '0x'),
      ).to.be.revertedWithCustomError(staking, 'OwnableUnauthorizedAccount');
    });
  });

  describe('admin turbo parameters', () => {
    it('owner can update turbo ratio and invalid zero ratio is rejected', async () => {
      await expect(staking.connect(owner).setTurboRatioBps(5_000))
        .to.emit(staking, 'TurboRatioUpdated')
        .withArgs(10_000, 5_000);
      expect(await staking.turboRatioBps()).to.equal(5_000);

      await expect(staking.connect(owner).setTurboRatioBps(0)).to.be.revertedWithCustomError(
        staking,
        'InvalidAmount',
      );
      await expect(staking.connect(alice).setTurboRatioBps(1)).to.be.revertedWithCustomError(
        staking,
        'OwnableUnauthorizedAccount',
      );
    });
  });
});
