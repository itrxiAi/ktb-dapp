// E2E 测试：注册 → 买节点 → 检查认购记录
// 复刻前端行为：链上转账 + personal_sign + API 调用
// 用法: node scripts-e2e-test.mjs
import { ethers } from './contracts/node_modules/ethers/lib.commonjs/index.js';
import fs from 'fs';

const API = 'http://localhost:3000';
const RPC = 'https://polygon.drpc.org';
const data = JSON.parse(fs.readFileSync('./test-wallets.json', 'utf8'));
const provider = new ethers.JsonRpcProvider(RPC);

function wallet(role) {
  return new ethers.Wallet(data.wallets[role].privateKey, provider);
}

// 复刻 src/utils/operation.ts 的 generateOperationHash
function operationHash({ operationType, amount, tokenType = 'KTB', description = '', walletAddress, timestamp }) {
  return [timestamp, operationType, amount, walletAddress.toLowerCase(), description, tokenType].join(':');
}

async function signOperation(w, params) {
  const timestamp = Date.now();
  const message = operationHash({ ...params, walletAddress: w.address, timestamp });
  const signature = await w.signMessage(message);
  return { timestamp, signature };
}

async function api(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

// ── Phase 1: 注册 ──
async function register(role, referrer) {
  const w = wallet(role);
  const refNorm = referrer ? referrer.toLowerCase() : undefined;
  const { timestamp, signature } = await signOperation(w, {
    operationType: 'USER_INIT',
    amount: 0,
    description: refNorm ?? '',
  });
  const r = await api('/api/user/init', {
    walletAddress: w.address,
    referrerAddress: refNorm,
    timestamp,
    signature,
  });
  console.log(`  ${role} (${w.address.slice(0, 10)}…): ${r.ok ? (r.json.exist ? '已存在' : '注册成功') : '失败 ' + JSON.stringify(r.json).slice(0, 100)}`);
  return r.ok;
}

// ── Phase 2: 买节点 ──
async function buyNode(role, amountUsdt, periodDays) {
  const w = wallet(role);
  const collection = '0xcdC0f0f84a296a69946a64a69F127847B16C8880';
  const fusdt = new ethers.Contract(data._contracts.FakeUSDT, [
    'function transfer(address to, uint256 amount) external returns (bool)',
  ], w);

  console.log(`  ${role}: 链上转账 ${amountUsdt} fUSDT → 收款钱包...`);
  const tx = await fusdt.transfer(collection, ethers.parseUnits(String(amountUsdt), 6));
  const receipt = await tx.wait(2); // 2 个确认（后端要求）
  const txHash = receipt.hash.toLowerCase();
  console.log(`  ${role}: tx ${txHash.slice(0, 18)}… 已确认，提交认购...`);

  const description = `${txHash}|${periodDays}`;
  const { timestamp, signature } = await signOperation(w, {
    operationType: 'NODE_SUBSCRIBE',
    amount: amountUsdt,
    tokenType: 'USDT',
    description,
  });
  const r = await api('/api/node/subscribe', {
    address: w.address,
    txHash,
    amount: amountUsdt,
    periodDays,
    timestamp,
    signature,
  });
  console.log(`  ${role}: ${r.ok ? '认购成功 ✓' : '认购失败 ' + JSON.stringify(r.json).slice(0, 150)}`);
  return r.ok;
}

const phase = process.argv[2] ?? 'all';

if (phase === 'register' || phase === 'all') {
  console.log('\n═══ Phase 1: 注册推荐链 ═══');
  console.log('root 无 ref 注册:');
  await register('root', undefined);
  console.log('user1 ← root, user2 ← user1, user3 ← user1, user4 ← root:');
  await register('user1', data.wallets.root.address);
  await register('user2', data.wallets.user1.address);
  await register('user3', data.wallets.user1.address);
  await register('user4', data.wallets.root.address);
}

if (phase === 'buy' || phase === 'all') {
  console.log('\n═══ Phase 2: 认购节点 ═══');
  await buyNode('user1', 500, 180);
  await buyNode('user2', 300, 360);
  await buyNode('user3', 200, 180);
}

// ── Phase 3: 提现 ──
async function withdraw(role, amount, tokenType) {
  const w = wallet(role);
  const to = w.address.toLowerCase();
  const { timestamp, signature } = await signOperation(w, {
    operationType: 'WITHDRAW',
    amount,
    tokenType,
    description: to,
  });
  const r = await api('/api/withdraw', {
    walletAddress: w.address,
    amount,
    tokenType,
    description: to,
    timestamp,
    signature,
  });
  console.log(`  ${role}: 提现 ${amount} ${tokenType} → ${r.ok ? '已受理 ✓' : '失败 ' + JSON.stringify(r.json).slice(0, 150)}`);
  return r.ok;
}

if (phase === 'withdraw') {
  console.log('\n═══ Phase 3: 提现 KTB ═══');
  await withdraw('user1', 2, 'KTB');
}
