import { ethers } from 'ethers';
import fs from 'fs';

// ── 加载密钥 ──
const envText = fs.readFileSync('/Users/skywalker/Downloads/projects/ktb/ktb-dapp/contracts/.env', 'utf8');
const env = {};
for (const line of envText.split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.+)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}
const _wf = JSON.parse(fs.readFileSync('/Users/skywalker/Downloads/projects/ktb/ktb-dapp/test-wallets.json', 'utf8'));
const wallets = _wf.wallets || Object.values(_wf).filter(v => v && v.privateKey);
const user1key = (_wf.wallets?.user1?.privateKey) || (Array.isArray(wallets) ? (wallets.find(w => w.address?.toLowerCase() === '0xf0014c3d6b116f8134addb0ce2ffdafa74c912f9') || wallets[0]).privateKey : Object.values(wallets)[0].privateKey);
const depKey = env.DEPLOYER_PRIVATE_KEY || env.PRIVATE_KEY;

const provider = new ethers.JsonRpcProvider('https://polygon.drpc.org');
const deployer = new ethers.Wallet(depKey, provider);
const user1 = new ethers.Wallet(user1key, provider);

const FUSDT = '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac';
const USDT  = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
const KTB   = '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39';
const ROUTER = '0xa5E0829CaCEd8fFDD4De3c43696c57F7D7A678ff';
const ANCHOR = '0xD9f6CE66C236F88704D62e49a897C8582fb62200';

const erc20 = ['function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)'];
const fusdt = new ethers.Contract(FUSDT, [...erc20, 'function lpManager() view returns (address)', 'function noSwapPair() view returns (address)'], provider);
const usdt = new ethers.Contract(USDT, erc20, provider);
const ktb = new ethers.Contract(KTB, erc20, provider);
const routerAbi = ['function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)', 'function swapExactTokensForTokens(uint256,uint256,address[],address,uint256)'];

// ── 前置验证 ──
const lpm = await fusdt.lpManager();
console.log('lpManager:', lpm, '| deployer:', deployer.address, '| 匹配:', lpm.toLowerCase() === deployer.address.toLowerCase());
console.log('noSwapPair:', await fusdt.noSwapPair(), '(应为锚定池', ANCHOR + ')');
console.log('deployer POL:', ethers.formatEther(await provider.getBalance(deployer.address)));
console.log('user1 POL:', ethers.formatEther(await provider.getBalance(user1.address)));

const deadline = Math.floor(Date.now() / 1000) + 600;

async function ensureApproval(token, owner, spender, needed, label) {
  const cur = await token.allowance(owner.address, spender);
  if (cur < needed) {
    const tx = await token.connect(owner).approve(spender, ethers.MaxUint256);
    await tx.wait(1);
    console.log(`  ${label} 已授权 router`);
  } else {
    console.log(`  ${label} 授权已存在`);
  }
}

// ── 实验B: 锚定池尘埃 swap（3 笔交替方向，每笔 0.00001）──
console.log('\n══ 实验B: 锚定池尘埃 swap ══');
await ensureApproval(usdt, deployer, ROUTER, 1000n, 'USDT');
await ensureApproval(fusdt, deployer, ROUTER, 1000n, 'fUSDT');
const DUST = 10n; // 10 raw units = 0.00001
for (const [i, [inp, outp, inSym]] of [[0, [USDT, FUSDT, 'USDT']], [1, [FUSDT, USDT, 'fUSDT']], [2, [USDT, FUSDT, 'USDT']]].entries ? [[USDT,FUSDT,'USDT'],[FUSDT,USDT,'fUSDT'],[USDT,FUSDT,'USDT']].entries() : []) {
  try {
    const tx = await new ethers.Contract(ROUTER, routerAbi, deployer).swapExactTokensForTokens(
      DUST, 0, [inp, outp], deployer.address, deadline, { gasLimit: 300000 }
    );
    const rc = await tx.wait(1);
    console.log(`  swap${i+1} (${inSym}→): ${tx.hash} 状态${rc.status}`);
  } catch (e) {
    console.log(`  swap${i+1} 失败:`, (e.message || '').slice(0, 120));
    break;
  }
}

// ── 实验A: user1 主池卖出 0.00001 KTB ──
console.log('\n══ 实验A: 主池卖出 0.00001 KTB ══');
const sellAmt = ethers.parseUnits('0.00001', 18);
await ensureApproval(ktb, user1, ROUTER, sellAmt, 'KTB');
try {
  const tx = await new ethers.Contract(ROUTER, routerAbi, user1).swapExactTokensForTokensSupportingFeeOnTransferTokens(
    sellAmt, 0, [KTB, FUSDT], user1.address, deadline, { gasLimit: 500000 }
  );
  const rc = await tx.wait(1);
  console.log(`  卖出 tx: ${tx.hash} 状态${rc.status}`);
} catch (e) {
  console.log('  卖出失败:', (e.message || '').slice(0, 200));
}
console.log('\n完成。等 15-30 分钟后查 dexscreener/ave 看变化。');
