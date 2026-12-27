#!/usr/bin/env node
/**
 * 老系统用户/节点订单迁移执行脚本（走 admin 接口通道）
 *
 * 模式：
 *   迁移  node scripts/migrate-orig-users.mjs --yes [--api http://localhost:3000]
 *   对账  node scripts/migrate-orig-users.mjs --verify-only [--db-prod]
 *   一把梭 node scripts/migrate-orig-users.mjs --yes --verify --api https://ktb-global.xyz --db-prod
 *
 * 对账口径（--verify）：
 *   1. 先调用 sync-orig-chain.mjs 增量扫链，拿到链上【当前】真实数据
 *   2. 直连目标业务库（local 或 prod 经 SSH 隧道）
 *   3. 逐条比对 user_info / node_subscription / genesis_node 与链上数据
 *   不经过 CSV 二手数据、不信赖迁移脚本自己上报的结果。
 *
 * 幂等：用户按地址幂等；订单按老 tx（chainOrderId）幂等。中断可重跑。
 *
 * 总额度口径（2026-12-25 决策）：一律按官方三阶段折扣表重算，不用链上原始 totalUsd：
 *   一阶段 180天8折/360天5折；二阶段 180天8.5折/360天6折；三阶段 180天9折/360天7折
 *   （早鸟成交价作废，一视同仁——含创世大户）
 */
import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const YES = flag('--yes');
const VERIFY = flag('--verify') || flag('--verify-only');
const VERIFY_ONLY = flag('--verify-only');
const DB_PROD = flag('--db-prod');
const NO_SCAN = flag('--no-scan');
const API = (opt('--api') || 'http://localhost:3000').replace(/\/$/, '');
const DATA = opt('--data') || 'doc/ref-site/chain-data/orig-chain-cache.json';

const envText = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
const envVal = (k) => { const m = envText.match(new RegExp(`^${k}="?([^"\\n]*)"`, 'm')); return m ? m[1].trim() : ''; };
const TOKEN = opt('--token') || envVal('AUTH_BEARER');
const ROOT = (opt('--root') || envVal('ROOT_USER_ADDRESS') || '0xcdC0f0f84a296a69946a64a69F127847B16C8880').toLowerCase();
const ORIG_ROOT = '0xface9a543a9ef7ed2e3c838920b20ba4521dd3f8';
const mapParent = (p) => (p === ORIG_ROOT ? ROOT : p);
const lc = (s) => (s || '').toLowerCase();

// 官方三阶段折扣表（本金/总额度 比例）
const RATE = { 1: { 180: 0.8, 360: 0.5 }, 2: { 180: 0.85, 360: 0.6 }, 3: { 180: 0.9, 360: 0.7 } };
// 扫链解码的浮点噪声（99999.99999999999）按 USDT 原生 6 位精度收拢
const round6 = (x) => String(Math.round(Number(x) * 1e6) / 1e6);
const docTotal = (p) => {
  const r = RATE[p.phase]?.[p.duration];
  if (!r) throw new Error(`官方表无此折扣组合: phase${p.phase}/${p.duration}d (tx ${p.tx})`);
  return (Number(round6(p.principalUsd)) / r).toFixed(6);
};

if (!YES && !VERIFY_ONLY && !VERIFY) {
  console.log('用法: --yes 迁移 | --verify-only 对账 | --yes --verify 迁移+对账');
  process.exit(0);
}

const loadCache = () => JSON.parse(fs.readFileSync(DATA, 'utf8'));

// ================= 迁移执行 =================
async function migrate() {
  if (!TOKEN) { console.error('缺少 admin token（--token 或 .env AUTH_BEARER）'); process.exit(1); }
  const cache = loadCache();

  // 拓扑排序：父先子后
  const parentOf = new Map();
  for (const b of cache.binds) parentOf.set(b.user, mapParent(b.parent));
  const placed = new Set([ROOT]);
  const queue = [...parentOf.keys()];
  const topo = [];
  let guard = queue.length * 10;
  while (queue.length && guard-- > 0) {
    const u = queue.shift();
    const p = parentOf.get(u);
    if (placed.has(p)) { topo.push([u, p]); placed.add(u); }
    else queue.push(u);
  }
  if (queue.length) { console.error('拓扑排序失败:', queue.length); process.exit(1); }
  // 增量预筛：直连目标库摸底，只发真正缺的记录（数据库不可达时退化为全量幂等重放）
  let todoUsers = topo;
  const sortedAll = [...cache.purchases].sort((a, b) => a.ts - b.ts);
  let todoOrders = sortedAll;
  {
    let conn = null;
    try {
      conn = await connectDb();
      const existing = await conn.prisma.user_info.findMany({ select: { address: true } });
      const existSet = new Set(existing.map((x) => lc(x.address)));
      const subs = await conn.prisma.node_subscription.findMany({ where: { chain_order_id: { not: null } }, select: { chain_order_id: true } });
      const txSet = new Set(subs.map((x) => lc(x.chain_order_id)));
      todoUsers = topo.filter(([u]) => !existSet.has(lc(u)));
      todoOrders = sortedAll.filter((x) => !txSet.has(lc(x.tx)));
      console.log(`增量摸底: 用户缺 ${todoUsers.length}/${topo.length}｜订单缺 ${todoOrders.length}/${sortedAll.length}`);
    } catch (e) {
      console.log('摸底失败，退化为全量幂等重放:', e.message);
    } finally {
      if (conn) { await conn.prisma.$disconnect(); if (conn.tunnel) conn.tunnel.kill(); }
    }
  }
  console.log(`迁移计划: 用户 ${todoUsers.length} + 订单 ${todoOrders.length} | 目标 ${API} | root ${ROOT.slice(0, 10)}…`);

  // 限流 20 req/s/IP：节流 ~12/s + 429 退避重试
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let lastCall = 0;
  async function post(pathname, body) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const gap = Date.now() - lastCall;
      if (gap < 85) await sleep(85 - gap);
      lastCall = Date.now();
      const res = await fetch(API + pathname, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 429) { await sleep(500 * (attempt + 1)); continue; }
      return { ok: res.ok, status: res.status, json };
    }
    return { ok: false, status: 429, json: { error: 'rate limited after retries' } };
  }

  const report = { usersCreated: 0, usersExist: 0, userFailed: [], conflicts: [], ordersCreated: 0, ordersDupe: 0, orderFailed: [] };

  // 1. root 就位
  const rootRes = await post('/api/admin/users', { address: ROOT });
  if (!rootRes.ok) { console.error('root 创建失败:', rootRes.json); process.exit(1); }
  console.log('root 就位' + (rootRes.json.exist ? '（已存在）' : '（新建）'));

  // 2. 拓扑序建用户
  for (const [u, p] of todoUsers) {
    const r = await post('/api/admin/users', { address: u, referrer: p });
    if (!r.ok) { report.userFailed.push({ u, err: r.json?.error || r.status }); continue; }
    if (r.json.exist) {
      report.usersExist++;
      if (lc(r.json.data?.superior) !== lc(p)) report.conflicts.push({ u, expected: p, actual: r.json.data?.superior });
    } else report.usersCreated++;
    const done = report.usersCreated + report.usersExist;
    if (done % 50 === 0) console.log('  用户进度', done, '/', todoUsers.length);
  }
  console.log(`用户完成: 新建 ${report.usersCreated}｜已存在 ${report.usersExist}｜失败 ${report.userFailed.length}｜冲突 ${report.conflicts.length}`);

  // 3. 时间序录订单
  for (const p of todoOrders) {
    const r = await post('/api/admin/nodes', {
      address: p.buyer,
      chainOrderId: p.tx,
      investUsdt: round6(p.principalUsd),
      totalValueUsdt: docTotal(p),
      periodDays: p.duration,
      phase: p.phase,
      discount: RATE[p.phase]?.[p.duration],
      startAt: new Date(p.ts * 1000).toISOString(),
    });
    if (!r.ok) {
      if ((r.json?.error || '').includes('TRANSACTION_ALREADY_USED')) report.ordersDupe++;
      else report.orderFailed.push({ tx: p.tx.slice(0, 14), err: r.json?.error || r.status });
    } else report.ordersCreated++;
    const done = report.ordersCreated + report.ordersDupe;
    if (done % 25 === 0) console.log('  订单进度', done, '/', todoOrders.length);
  }
  console.log(`订单完成: 新建 ${report.ordersCreated}｜幂等跳过 ${report.ordersDupe}｜失败 ${report.orderFailed.length}`);

  const ok = report.userFailed.length === 0 && report.orderFailed.length === 0 &&
    report.usersCreated + report.usersExist === todoUsers.length &&
    report.ordersCreated + report.ordersDupe === todoOrders.length;
  console.log(ok ? '✅ 迁移动作全部完成' : '⚠️ 迁移有失败项，重跑可续');
  if (report.conflicts.length) console.log('⚠️ 冲突样本:', report.conflicts.slice(0, 5));
  fs.writeFileSync('/tmp/migrate-report.json', JSON.stringify(report, null, 1));
  return ok;
}

// ================= 目标库连接（prod 经 SSH 隧道） =================
async function connectDb() {
  const { PrismaClient } = await import('@prisma/client');
  let tunnel = null;
  if (DB_PROD) {
    const raw = envVal('PROD_DATABASE_URL');
    if (!raw) throw new Error('.env 缺少 PROD_DATABASE_URL');
    const u = new URL(raw);
    const sshTarget = process.env.PROD_SSH || 'root@8.216.2.141';
    const localPort = 15433;
    tunnel = spawn('ssh', ['-N', '-L', `${localPort}:${u.hostname}:${u.port || 5432}`, '-o', 'ConnectTimeout=10', '-o', 'ExitOnForwardFailure=yes', sshTarget], { stdio: 'ignore' });
    await new Promise((resolve, reject) => {
      let left = 20;
      const tryOnce = () => {
        const sk = net.createConnection({ host: '127.0.0.1', port: localPort, timeout: 2000 });
        sk.on('connect', () => { sk.end(); resolve(); });
        sk.on('error', () => (--left > 0 ? setTimeout(tryOnce, 500) : reject(new Error('SSH 隧道失败'))));
        sk.on('timeout', () => { sk.destroy(); --left > 0 ? setTimeout(tryOnce, 500) : reject(new Error('SSH 隧道超时')); });
      };
      tryOnce();
    });
    u.hostname = '127.0.0.1';
    u.port = String(localPort);
    return { prisma: new PrismaClient({ datasources: { db: { url: u.toString() } } }), tunnel };
  }
  return { prisma: new PrismaClient(), tunnel: null };
}

// ================= 链上直对账 =================
async function verify() {
  // 1. 刷新链上数据（增量扫链 → cache 更新为链上当前真实状态）
  if (!NO_SCAN) {
    console.log('扫链刷新数据…');
    const r = spawnSync('node', ['scripts/sync-orig-chain.mjs'], { stdio: 'pipe', encoding: 'utf8' });
    if (r.status !== 0) { console.error('扫链失败:', (r.stderr || r.stdout || '').slice(-500)); process.exit(1); }
    const m = (r.stdout || '').match(/bound[^\n]*|purchase[^\n]*/gi);
    console.log('扫链完成' + (m ? ': ' + m.slice(-2).join(' / ') : ''));
  }
  const cache = loadCache();
  console.log(`链上真值: 绑定 ${cache.binds.length}｜购买 ${cache.purchases.length}｜创世 ${cache.genesis.length}`);

  // 2. 连接目标业务库
  const conn = await connectDb();
  const prisma = conn.prisma, tunnel = conn.tunnel;
  console.log(DB_PROD ? '目标: 生产库（经 SSH 隧道）' : '目标: 本地库');

  const fail = { usersMissing: [], superiorMismatch: [], ordersMissing: [], orderMismatch: [], genesisMismatch: [] };
  try {
    // 3a. 绑定核对：每个链上用户在库里存在且 superior 正确
    const allUsers = await prisma.user_info.findMany({ select: { address: true, superior: true } });
    const byAddr = new Map(allUsers.map((x) => [lc(x.address), x]));
    for (const b of cache.binds) {
      const row = byAddr.get(lc(b.user));
      if (!row) { fail.usersMissing.push(b.user); continue; }
      const expect = lc(mapParent(b.parent));
      if (lc(row.superior) !== expect) fail.superiorMismatch.push({ u: b.user, expect, actual: lc(row.superior) });
    }

    // 3b. 订单核对：按 tx 幂等键逐条比对金额/周期/阶段
    const subs = await prisma.node_subscription.findMany({ where: { chain_order_id: { not: null } }, select: { chain_order_id: true, user_address: true, invest_usdt: true, total_value_usdt: true, period_days: true, phase: true } });
    const byTx = new Map(subs.map((x) => [lc(x.chain_order_id), x]));
    const eps = (a, b) => Math.abs(Number(a) - Number(b)) <= Math.max(0.001, Math.abs(Number(b)) * 1e-6);
    for (const p of cache.purchases) {
      const row = byTx.get(lc(p.tx));
      if (!row) { fail.ordersMissing.push(p.tx); continue; }
      const bad = [];
      if (lc(row.user_address) !== lc(p.buyer)) bad.push('buyer');
      if (!eps(row.invest_usdt, round6(p.principalUsd))) bad.push(`invest ${row.invest_usdt}≠${round6(p.principalUsd)}`);
      if (!eps(row.total_value_usdt, docTotal(p))) bad.push(`total ${row.total_value_usdt}≠表${docTotal(p)}`);
      if (row.period_days !== p.duration) bad.push('period');
      if (row.phase !== p.phase) bad.push('phase');
      if (bad.length) fail.orderMismatch.push({ tx: p.tx.slice(0, 14), bad });
    }

    // 3c. 创世核对：链上 genesis 用户的 shares/accumulated 与库一致
    for (const g of cache.genesis) {
      const row = await prisma.genesis_node.findUnique({ where: { user_address: lc(g.user) } })
        ?? await prisma.genesis_node.findFirst({ where: { user_address: { equals: g.user, mode: 'insensitive' } } });
      const expectAcc = cache.purchases.filter((p) => lc(p.buyer) === lc(g.user)).reduce((s, p) => s + Number(round6(p.principalUsd)), 0);
      const expectShares = Math.floor(expectAcc / 50000);
      // 基线核对：链上数值是下限——新系统入金会让 acc/shares 合法超出，
      // 只校验"不少算"（acc/shares 不低于链上基线）与 rank 精确一致。
      const accNotLess = Number(row?.accumulated ?? 0) >= expectAcc - 1e-6;
      const sharesNotLess = (row?.shares ?? 0) >= expectShares;
      if (!row || !row.qualified || !sharesNotLess || !accNotLess || row.rank !== g.number) {
        fail.genesisMismatch.push({ u: g.user.slice(0, 12), expect: { acc: expectAcc, shares: expectShares, rank: g.number }, actual: row ? { acc: String(row.accumulated), shares: row.shares, rank: row.rank, qualified: row.qualified } : null });
      }
    }
  } finally {
    await prisma.$disconnect();
    if (tunnel) tunnel.kill();
  }

  // 4. 报告
  console.log('\n===== 链上直对账 =====');
  console.log(`绑定核对: ${cache.binds.length - fail.usersMissing.length - fail.superiorMismatch.length}/${cache.binds.length} 通过（缺失 ${fail.usersMissing.length}｜上级不符 ${fail.superiorMismatch.length}）`);
  console.log(`订单核对: ${cache.purchases.length - fail.ordersMissing.length - fail.orderMismatch.length}/${cache.purchases.length} 通过（缺失 ${fail.ordersMissing.length}｜字段不符 ${fail.orderMismatch.length}）`);
  console.log(`创世核对: ${cache.genesis.length - fail.genesisMismatch.length}/${cache.genesis.length} 通过`);
  for (const [k, arr] of Object.entries(fail)) if (arr.length) console.log(`✗ ${k} 样本:`, arr.slice(0, 3));
  const pass = Object.values(fail).every((a) => a.length === 0);
  console.log(pass ? '\n✅ 链上直对账全部通过：业务库与链上真值一致' : '\n⚠️ 对账发现差异，见上方明细');
  fs.writeFileSync('/tmp/migrate-verify.json', JSON.stringify(fail, null, 1));
  process.exit(pass ? 0 : 2);
}

// ================= 主流程 =================
if (VERIFY_ONLY) {
  await verify();
} else {
  if (YES) {
    const ok = await migrate();
    if (!ok) { console.error('迁移未全部成功，先修复再对账'); process.exit(1); }
  }
  if (VERIFY) await verify();
  else if (YES) console.log('\n提示：加 --verify 可在迁移后立刻链上直对账');
}
