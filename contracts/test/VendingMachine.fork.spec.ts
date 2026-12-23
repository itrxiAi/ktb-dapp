import { expect } from 'chai';
import { ethers, network } from 'hardhat';

// 主网已部署的实时系统（fork 上直接打真实合约）
const KTB = '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39';
const FAKE_USDT = '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac';
const REAL_USDT = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
const ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';
const PAIR = '0xc97312fFb5A84e522BA1fB56270DE2b2171D4c2E';
const DEPLOYER = '0x0cdde6409bde0088779c7753c5b959c0c84617d5'; // fUSDT owner
const USDT_WHALE = '0x8932fe7726c1ee743f662f485c3e5a5d1d595f71';

const ERC20_ABI = [
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function transfer(address to, uint256 amount) external returns (bool)',
  'function balanceOf(address account) external view returns (uint256)',
  'function mint(address to, uint256 amount) external',
];
const ROUTER_ABI = [
  'function getAmountsOut(uint256 amountIn, address[] path) external view returns (uint256[] amounts)',
];

const isFork = process.env.FORK_POLYGON === 'true';
const describeFork = isFork ? describe : describe.skip;

describeFork('VendingMachine fork (live mainnet system state)', function () {
  this.timeout(180_000);

  async function setupMachine() {
    const [owner, user] = await ethers.getSigners();

    // 给 owner 和用户充 gas 之外的杂物
    const VendingMachine = await ethers.getContractFactory('VendingMachine');
    const machine = await VendingMachine.deploy(REAL_USDT, FAKE_USDT, ROUTER, KTB, owner.address);
    await machine.waitForDeployment();
    const machineAddr = await machine.getAddress();

    //  impersonate fUSDT owner（deployer），mint 库存给兑换机
    await network.provider.request({ method: 'hardhat_impersonateAccount', params: [DEPLOYER] });
    await network.provider.send('hardhat_setBalance', [DEPLOYER, '0x1000000000000000000']);
    const deployerSigner = await ethers.getSigner(DEPLOYER);
    const fakeUsdtAsOwner: any = new ethers.Contract(FAKE_USDT, ERC20_ABI, deployerSigner);
    const stock = ethers.parseUnits('100000', 6); // 10 万库存
    await fakeUsdtAsOwner.mint(machineAddr, stock);

    // 从 whale 给用户注资真 USDT
    await network.provider.request({ method: 'hardhat_impersonateAccount', params: [USDT_WHALE] });
    await network.provider.send('hardhat_setBalance', [USDT_WHALE, '0x1000000000000000000']);
    const whale = await ethers.getSigner(USDT_WHALE);
    const usdtAsWhale: any = new ethers.Contract(REAL_USDT, ERC20_ABI, whale);
    const seed = ethers.parseUnits('1000', 6);
    await usdtAsWhale.transfer(user.address, seed);

    return { owner, user, machine, machineAddr, stock };
  }

  it('exchange: 真U 1:1 换 fUSDT，数字精确', async () => {
    const { user, machine, machineAddr } = await setupMachine();
    const realUsdt: any = new ethers.Contract(REAL_USDT, ERC20_ABI, user);
    const fakeUsdt: any = new ethers.Contract(FAKE_USDT, ERC20_ABI, user);

    const amount = ethers.parseUnits('100', 6);
    await realUsdt.approve(machineAddr, amount);
    const fakeBefore = await fakeUsdt.balanceOf(user.address);
    await machine.connect(user).exchange(amount);

    expect(await fakeUsdt.balanceOf(user.address)).to.equal(fakeBefore + amount);
    expect(await realUsdt.balanceOf(machineAddr)).to.equal(amount);
    expect(await realUsdt.balanceOf(user.address)).to.equal(ethers.parseUnits('900', 6));
  });

  it('buyKtb zap: 一笔交易真U进、KTB直达用户，与 router 报价一致', async () => {
    const { user, machine, machineAddr } = await setupMachine();
    const realUsdt: any = new ethers.Contract(REAL_USDT, ERC20_ABI, user);
    const fakeUsdt: any = new ethers.Contract(FAKE_USDT, ERC20_ABI, user);
    const ktb: any = new ethers.Contract(KTB, ERC20_ABI, user);
    const router: any = new ethers.Contract(ROUTER, ROUTER_ABI, user);

    const usdtIn = ethers.parseUnits('100', 6);
    await realUsdt.approve(machineAddr, usdtIn);

    // 预期产出 = router 对 100 fUSDT 的报价
    const quoted = (await router.getAmountsOut(usdtIn, [FAKE_USDT, KTB]))[1];
    expect(quoted).to.be.gt(0n);

    const ktbBefore = await ktb.balanceOf(user.address);
    const pairFakeBefore = await fakeUsdt.balanceOf(PAIR);
    const usdtBefore = await realUsdt.balanceOf(user.address);
    const deadline = (await ethers.provider.getBlock('latest'))!.timestamp + 1200;
    const minOut = (quoted * 97n) / 100n;

    await machine.connect(user).buyKtb(usdtIn, minOut, deadline);

    const ktbGot = (await ktb.balanceOf(user.address)) - ktbBefore;
    // zap 不走 fee-on-transfer 路径（买入无税），应精确等于报价
    expect(ktbGot).to.equal(quoted);
    // 兑换机收到真U
    expect(await realUsdt.balanceOf(machineAddr)).to.equal(usdtIn);
    // 池子的 fUSDT 增加了 usdtIn（库存流入池子）
    expect(await fakeUsdt.balanceOf(PAIR)).to.equal(pairFakeBefore + usdtIn);
    // 用户真U净支出 usdtIn（用相对值，测试间共享 signer 状态）
    expect(usdtBefore - (await realUsdt.balanceOf(user.address))).to.equal(usdtIn);
    console.log(`      zap 实测: 100 真U -> ${ethers.formatUnits(ktbGot, 18)} KTB`);
  });

  it('库存不足时 buyKtb 整笔 revert，用户真U不损失', async () => {
    const [owner, user] = await ethers.getSigners();
    const VendingMachine = await ethers.getContractFactory('VendingMachine');
    // 不补货的裸机
    const machine = await VendingMachine.deploy(REAL_USDT, FAKE_USDT, ROUTER, KTB, owner.address);
    await machine.waitForDeployment();
    const machineAddr = await machine.getAddress();

    await network.provider.request({ method: 'hardhat_impersonateAccount', params: [USDT_WHALE] });
    await network.provider.send('hardhat_setBalance', [USDT_WHALE, '0x1000000000000000000']);
    const whale = await ethers.getSigner(USDT_WHALE);
    const usdtAsWhale: any = new ethers.Contract(REAL_USDT, ERC20_ABI, whale);
    await usdtAsWhale.transfer(user.address, ethers.parseUnits('1000', 6));

    const realUsdt: any = new ethers.Contract(REAL_USDT, ERC20_ABI, user);
    const usdtIn = ethers.parseUnits('100', 6);
    await realUsdt.approve(machineAddr, usdtIn);
    const deadline = (await ethers.provider.getBlock('latest'))!.timestamp + 1200;

    const usdtBeforeRevert = await realUsdt.balanceOf(user.address);
    await expect(machine.connect(user).buyKtb(usdtIn, 1, deadline)).to.be.reverted;
    // revert 后用户真U分文未动
    expect(await realUsdt.balanceOf(user.address)).to.equal(usdtBeforeRevert);
  });

  it('sweep/withdraw 权限：owner 可提，非 owner revert', async () => {
    const { owner, user, machine, machineAddr } = await setupMachine();
    const realUsdt: any = new ethers.Contract(REAL_USDT, ERC20_ABI, user);
    const fakeUsdt: any = new ethers.Contract(FAKE_USDT, ERC20_ABI, user);

    // 先制造一点沉淀
    const amount = ethers.parseUnits('50', 6);
    await realUsdt.approve(machineAddr, amount);
    await machine.connect(user).exchange(amount);

    // 非 owner 不可 sweep/withdraw
    await expect(machine.connect(user).sweepUsdt(user.address, amount)).to.be.reverted;
    await expect(machine.connect(user).withdrawFakeUsdt(user.address, 1)).to.be.reverted;

    // owner sweep 真U
    const ownerRealBefore = await realUsdt.balanceOf(owner.address);
    await machine.connect(owner).sweepUsdt(owner.address, amount);
    expect(await realUsdt.balanceOf(owner.address)).to.equal(ownerRealBefore + amount);

    // owner withdraw 库存 fUSDT
    const ownerFakeBefore = await fakeUsdt.balanceOf(owner.address);
    const stockBal = await fakeUsdt.balanceOf(machineAddr);
    await machine.connect(owner).withdrawFakeUsdt(owner.address, stockBal);
    expect(await fakeUsdt.balanceOf(owner.address)).to.equal(ownerFakeBefore + stockBal);
  });
});
