import { expect } from 'chai';
import { ethers } from 'hardhat';
import { KTB, MockPair } from '../typechain-types';

const ONE = 10n ** 18n;
const NAME = 'KTB';
const SYMBOL = 'KTB';
const SUPPLY = 210_000_000n;

describe('KTB token', () => {
  let ktb: KTB;
  let pair: MockPair;
  let pairAddr: string;
  let owner: any, alice: any, bob: any, taxWallet: any, hot: any, treasury: any, burner: any;

  beforeEach(async () => {
    [owner, alice, bob, taxWallet, hot, treasury, burner] = await ethers.getSigners();

    const KTBFactory = await ethers.getContractFactory('KTB');
    ktb = (await KTBFactory.deploy(
      NAME,
      SYMBOL,
      SUPPLY,
      treasury.address,
      taxWallet.address,
      hot.address,
      treasury.address,
      owner.address,
      burner.address,
      100n * ONE,
      600,
    )) as unknown as KTB;
    await ktb.waitForDeployment();

    const PairFactory = await ethers.getContractFactory('MockPair');
    pair = (await PairFactory.deploy()) as unknown as MockPair;
    await pair.waitForDeployment();
    pairAddr = await pair.getAddress();
  });

  async function pairSigner() {
    await ethers.provider.send('hardhat_impersonateAccount', [pairAddr]);
    await ethers.provider.send('hardhat_setBalance', [pairAddr, '0x1000000000000000000']);
    return ethers.getSigner(pairAddr);
  }

  describe('metadata and initial state', () => {
    it('mints fixed supply once to initialHolder and exposes tax/pool parameters', async () => {
      expect(await ktb.name()).to.equal(NAME);
      expect(await ktb.symbol()).to.equal(SYMBOL);
      expect(await ktb.totalSupply()).to.equal(SUPPLY * ONE);
      expect(await ktb.balanceOf(treasury.address)).to.equal(SUPPLY * ONE);
      expect(await ktb.sellTaxBps()).to.equal(600);
      expect(await ktb.POOL_FLOOR()).to.equal(100n * ONE);
      expect(await ktb.taxWallet()).to.equal(taxWallet.address);
      expect(await ktb.burner()).to.equal(burner.address);
    });

    it('fee-exempts contract, tax wallet, hot wallet and treasury', async () => {
      expect(await ktb.isFeeExempt(await ktb.getAddress())).to.equal(true);
      expect(await ktb.isFeeExempt(taxWallet.address)).to.equal(true);
      expect(await ktb.isFeeExempt(hot.address)).to.equal(true);
      expect(await ktb.isFeeExempt(treasury.address)).to.equal(true);
    });
  });

  describe('tax directions', () => {
    beforeEach(async () => {
      await ktb.connect(owner).setPair(pairAddr, true);
      await ktb.connect(treasury).transfer(alice.address, 10_000n * ONE);
      await ktb.connect(treasury).transfer(pairAddr, 10_000n * ONE);
    });

    it('buy from pair is 0% taxed', async () => {
      const signer = await pairSigner();
      await ktb.connect(signer).transfer(bob.address, 1000n * ONE);
      expect(await ktb.balanceOf(bob.address)).to.equal(1000n * ONE);
      expect(await ktb.balanceOf(taxWallet.address)).to.equal(0n);
    });

    it('sell to pair is 6% taxed in KTB to taxWallet', async () => {
      await ktb.connect(alice).transfer(pairAddr, 1000n * ONE);
      expect(await ktb.balanceOf(pairAddr)).to.equal(10_940n * ONE);
      expect(await ktb.balanceOf(taxWallet.address)).to.equal(60n * ONE);
    });

    it('P2P transfer is tax-free', async () => {
      await ktb.connect(alice).transfer(bob.address, 1000n * ONE);
      expect(await ktb.balanceOf(bob.address)).to.equal(1000n * ONE);
      expect(await ktb.balanceOf(taxWallet.address)).to.equal(0n);
    });

    it('fee-exempt seller bypasses sell tax', async () => {
      await ktb.connect(treasury).transfer(hot.address, 1000n * ONE);
      await ktb.connect(hot).transfer(pairAddr, 1000n * ONE);
      expect(await ktb.balanceOf(pairAddr)).to.equal(11_000n * ONE);
      expect(await ktb.balanceOf(taxWallet.address)).to.equal(0n);
    });

    it('owner and taxAdmin can update tax; new rate applies to sells', async () => {
      await expect(ktb.connect(owner).setSellTaxBps(500))
        .to.emit(ktb, 'TaxUpdated')
        .withArgs(600, 500);
      await ktb.connect(alice).transfer(pairAddr, 1000n * ONE);
      expect(await ktb.balanceOf(taxWallet.address)).to.equal(50n * ONE);

      await ktb.connect(owner).setTaxAdmin(bob.address, true);
      await expect(ktb.connect(bob).setSellTaxBps(600))
        .to.emit(ktb, 'TaxUpdated')
        .withArgs(500, 600);
    });

    it('non tax admin cannot update tax', async () => {
      await expect(ktb.connect(alice).setSellTaxBps(100)).to.be.revertedWithCustomError(
        ktb,
        'NotTaxAdmin',
      );
    });
  });

  describe('pool burn', () => {
    beforeEach(async () => {
      await ktb.connect(owner).setPair(pairAddr, true);
      await ktb.connect(treasury).transfer(pairAddr, 1000n * ONE);
    });

    it('burner burns 1% of pair balance and syncs pair', async () => {
      await expect(ktb.connect(burner).burnFromPair(pairAddr))
        .to.emit(ktb, 'PoolBurned')
        .withArgs(pairAddr, 10n * ONE);
      expect(await ktb.balanceOf(pairAddr)).to.equal(990n * ONE);
      expect(await pair.syncCalls()).to.equal(1n);
    });

    it('caps burn at POOL_FLOOR', async () => {
      await ethers.provider.send('hardhat_impersonateAccount', [pairAddr]);
      await ethers.provider.send('hardhat_setBalance', [pairAddr, '0x1000000000000000000']);
      const signer = await ethers.getSigner(pairAddr);
      await ktb.connect(signer).transfer(alice.address, 899n * ONE);
      expect(await ktb.balanceOf(pairAddr)).to.equal(101n * ONE);

      await ktb.connect(burner).burnFromPair(pairAddr);
      expect(await ktb.balanceOf(pairAddr)).to.equal(100n * ONE);
      await expect(ktb.connect(burner).burnFromPair(pairAddr)).to.be.revertedWithCustomError(
        ktb,
        'PoolFloorReached',
      );
    });

    it('non-burner cannot burn and unregistered pair reverts', async () => {
      await expect(ktb.connect(alice).burnFromPair(pairAddr)).to.be.revertedWithCustomError(
        ktb,
        'NotBurner',
      );
      await expect(ktb.connect(burner).burnFromPair(alice.address)).to.be.revertedWithCustomError(
        ktb,
        'NotAPair',
      );
    });
  });

  describe('admin and pause', () => {
    it('owner can rotate tax wallet and burner with events', async () => {
      await expect(ktb.connect(owner).setTaxWallet(bob.address))
        .to.emit(ktb, 'TaxWalletUpdated')
        .withArgs(taxWallet.address, bob.address);
      expect(await ktb.isFeeExempt(bob.address)).to.equal(true);

      await expect(ktb.connect(owner).setBurner(alice.address))
        .to.emit(ktb, 'BurnerUpdated')
        .withArgs(burner.address, alice.address);
    });

    it('pauses transfers and unpauses', async () => {
      await ktb.connect(owner).pause();
      await expect(
        ktb.connect(treasury).transfer(alice.address, 1n * ONE),
      ).to.be.revertedWithCustomError(ktb, 'EnforcedPause');
      await ktb.connect(owner).unpause();
      await ktb.connect(treasury).transfer(alice.address, 1n * ONE);
      expect(await ktb.balanceOf(alice.address)).to.equal(1n * ONE);
    });

    it('non-owner cannot administer', async () => {
      await expect(ktb.connect(alice).setPair(pairAddr, true)).to.be.revertedWithCustomError(
        ktb,
        'OwnableUnauthorizedAccount',
      );
      await expect(ktb.connect(alice).pause()).to.be.revertedWithCustomError(
        ktb,
        'OwnableUnauthorizedAccount',
      );
    });
  });
});
