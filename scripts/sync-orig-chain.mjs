#!/usr/bin/env node
/**
 * 原版 KTB 链上数据增量同步
 *
 * 扫描老系统 NodeSale / Registry 合约事件，产出：
 *   1. CSV 全量导出（orig-binds.csv / orig-purchases.csv / orig-genesis.csv）
 *   2. 可选 upsert 进数据库镜像表（orig_bind / orig_purchase / orig_genesis）
 *
 * 用法：
 *   node scripts/sync-orig-chain.mjs [--db] [--root 0x...] [--rpc url] [--out dir] [--full]
 *
 *   --db [local|prod]  写入数据库镜像表（二选一；CSV 每次必出）
 *                        local = .env 的 DATABASE_URL（默认）
 *                        prod  = .env 的 PROD_DATABASE_URL，经 SSH 隧道（PROD_SSH，默认 root@8.216.2.141）连接
 *   --root   把推荐树中属于原版 root 的 parent 置换为该地址（不传则 parent_mapped = 原始值）
 *   --rpc    覆盖扫描 RPC（默认 quicknode 公共节点，1 万块/次）
 *   --out    CSV 输出目录（默认 doc/ref-site/chain-data）
 *   --full   忽略 checkpoint 从部署块全量重扫（数据幂等，不会重复）
 *
 * 增量机制：<out>/orig-chain-cache.json 保存 checkpoint + 已解码事件，是唯一的同步状态。
 * 事件按 (tx,logIndex) 去重，重复扫描同一区间不会产生重复数据。
 */
import { createPublicClient, http, parseAbiItem, keccak256, toHex } from 'viem';
import { polygon } from 'viem/chains';
import fs from 'node:fs';
import path from 'node:path';

// ---------- 参数 ----------
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
// --db / --db local / --db prod / --db=prod
const dbArgRaw = opt('--db') && !opt('--db').startsWith('--') ? opt('--db') : (args.find((a) => a.startsWith('--db=')) || '').split('=')[1];
const DB_TARGET = flag('--db') || dbArgRaw ? (dbArgRaw || 'local') : null;
if (DB_TARGET && !['local', 'prod'].includes(DB_TARGET)) {
  console.error(`--db 目标只支持 local|prod，收到: ${DB_TARGET}`);
  process.exit(1);
}
const ROOT_REWRITE = (opt('--root') || process.env.ORIG_REWRITE_ROOT || '').toLowerCase() || null;
const RPC = opt('--rpc') || process.env.ORIG_SCAN_RPC || 'https://rpc-mainnet.matic.quiknode.pro';
const OUT_DIR = opt('--out') || 'doc/ref-site/chain-data';
const FULL = flag('--full');

// ---------- 常量 ----------
const NODE_SALE = '0x1865168E77671b2898e0BE40fFF0aEE77FEa5f0e';
const REGISTRY = '0x7Da7B8Bc47d15070793C949f798768a862b89993';
const DEPLOY_BLOCK = 96369165;
const SALE_START_TS = 1793260800; // 2026-10-29 16:00:00 +08（链上 initialize 参数）
const PHASE_LEN = 30 * 86400;
const ORIG_ROOT = '0xface9a543a9ef7ed2e3c838920b20ba4521dd3f8'; // 原版推荐树根（链上唯一无上级地址）
const CHUNK = 9900;
const CONCURRENCY = 6;

const purchasedEvent = parseAbiItem('event Purchased(address indexed buyer, uint256 indexed orderId, uint256 principalUsd, uint256 totalUsd, uint16 duration)');
const joinedEvent = parseAbiItem('event GenesisJoined(address indexed user, uint256 number)');
const BOUND_TOPIC = keccak256(toHex('Bound(address,address)'));

const addr = (topic) => ('0x' + topic.slice(-40)).toLowerCase();
const tsToBeijing = (ts) => new Date(ts * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }).replaceAll('/', '-');
const phaseOf = (ts) => Math.max(1, Math.floor((ts - SALE_START_TS) / PHASE_LEN) + 1);
const csvEsc = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
};

// ---------- 状态缓存 ----------
fs.mkdirSync(OUT_DIR, { recursive: true });
const CACHE_PATH = path.join(OUT_DIR, 'orig-chain-cache.json');
const cache = fs.existsSync(CACHE_PATH)
  ? JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'))
  : { lastBlock: 0, binds: [], purchases: [], genesis: [], blockTimes: {} };
if (FULL) cache.lastBlock = 0;

// ---------- 扫描 ----------
const client = createPublicClient({ chain: polygon, transport: http(RPC) });
const head = Number(await client.getBlockNumber());
const fromBlock = Math.max(DEPLOY_BLOCK, (cache.lastBlock || DEPLOY_BLOCK - 1) + 1);
console.log(`扫描范围: ${fromBlock} → ${head}（${Math.max(0, Math.ceil((head - fromBlock) / CHUNK))} 块段 ×${CONCURRENCY}并发）root 置换: ${ROOT_REWRITE || '关闭'}`);

// 日志自带 blockTimestamp（quicknode）则免去 getBlock；缺失再补
const logTs = (l) => (l.blockTimestamp ? Number(BigInt(l.blockTimestamp)) : null);

async function scanChunk([from, to]) {
  for (let retry = 0; retry < 4; retry++) {
    try {
      const [purchaseLogs, joinLogs, registryLogs] = await Promise.all([
        client.getLogs({ address: NODE_SALE, event: purchasedEvent, fromBlock: BigInt(from), toBlock: BigInt(to) }),
        client.getLogs({ address: NODE_SALE, event: joinedEvent, fromBlock: BigInt(from), toBlock: BigInt(to) }),
        client.getLogs({ address: REGISTRY, topics: [BOUND_TOPIC], fromBlock: BigInt(from), toBlock: BigInt(to) }),
      ]);
      const out = { from, to, purchases: [], joins: [], binds: [], blockTimes: {} };
      const all = [...purchaseLogs, ...joinLogs, ...registryLogs];
      // 时间戳：优先日志内联，缺失的统一补 getBlock
      const missing = new Set();
      for (const l of all) {
        const ts = logTs(l);
        const b = Number(l.blockNumber);
        if (ts) out.blockTimes[b] = ts;
        else if (!(b in out.blockTimes) && !cache.blockTimes[b]) missing.add(b);
      }
      await Promise.all(
        [...missing].map(async (b) => {
          const blk = await client.getBlock({ blockNumber: BigInt(b) });
          out.blockTimes[b] = Number(blk.timestamp);
        }),
      );
      for (const l of purchaseLogs) {
        const b = Number(l.blockNumber);
        const ts = out.blockTimes[b] || cache.blockTimes[b];
        out.purchases.push({
          key: `${l.transactionHash}:${l.logIndex}`,
          buyer: l.args.buyer.toLowerCase(),
          orderId: l.args.orderId.toString(),
          principalUsd: (Number(l.args.principalUsd) / 1e18).toString(),
          totalUsd: (Number(l.args.totalUsd) / 1e18).toString(),
          duration: Number(l.args.duration),
          block: b, tx: l.transactionHash, ts,
        });
      }
      for (const l of joinLogs) {
        const b = Number(l.blockNumber);
        out.joins.push({
          key: `${l.transactionHash}:${l.logIndex}`,
          user: l.args.user.toLowerCase(),
          number: Number(l.args.number),
          block: b, tx: l.transactionHash,
          ts: out.blockTimes[b] || cache.blockTimes[b],
        });
      }
      for (const l of registryLogs) {
        if (l.topics[0] !== BOUND_TOPIC) continue; // RPC 偶发返回不匹配日志，客户端再过滤
        const b = Number(l.blockNumber);
        out.binds.push({
          key: `${l.transactionHash}:${l.logIndex}`,
          user: addr(l.topics[1]),
          parent: addr(l.topics[2]),
          block: b, tx: l.transactionHash,
          ts: out.blockTimes[b] || cache.blockTimes[b],
        });
      }
      return out;
    } catch (e) {
      console.error(`块段 ${from}-${to} 第${retry + 1}次失败: ${e.message?.slice(0, 70)}`);
      await new Promise((r) => setTimeout(r, 800 * (retry + 1)));
    }
  }
  throw new Error(`块段 ${from}-${to} 多次失败，中止（已落盘进度不丢，重跑续扫）`);
}

// 并发扫描 + 按顺序连续合并，逐块段落盘
const chunks = [];
for (let from = fromBlock; from <= head; from += CHUNK) chunks.push([from, Math.min(from + CHUNK - 1, head)]);
const results = new Map();
const seen = new Set([...cache.binds, ...cache.purchases, ...cache.genesis].map((x) => x.key));
let newCount = 0;
let contiguousFrom = fromBlock;

function mergeContiguous() {
  while (results.has(contiguousFrom)) {
    const r = results.get(contiguousFrom);
    results.delete(contiguousFrom);
    Object.assign(cache.blockTimes, r.blockTimes);
    for (const p of r.purchases) {
      if (seen.has(p.key)) continue;
      seen.add(p.key);
      cache.purchases.push({ ...p, phase: phaseOf(p.ts) });
      newCount++;
    }
    for (const j of r.joins) {
      if (seen.has(j.key)) continue;
      seen.add(j.key);
      cache.genesis.push(j);
      newCount++;
    }
    for (const b of r.binds) {
      if (seen.has(b.key)) continue;
      seen.add(b.key);
      cache.binds.push(b);
      newCount++;
    }
    cache.lastBlock = r.to;
    contiguousFrom = r.to + 1;
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
  }
}

if (chunks.length) {
  let idx = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, async () => {
      while (idx < chunks.length) {
        const c = chunks[idx++];
        results.set(c[0], await scanChunk(c));
        mergeContiguous();
      }
    }),
  );
}
cache.binds.sort((a, b) => a.block - b.block);
cache.purchases.sort((a, b) => a.ts - b.ts);
cache.genesis.sort((a, b) => a.number - b.number);
fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
console.log(`新增 ${newCount} 条事件｜累计: 绑定 ${cache.binds.length} / 购买 ${cache.purchases.length} / 创世 ${cache.genesis.length}`);

// ---------- root 置换 ----------
const mapParent = (p) => (ROOT_REWRITE && p === ORIG_ROOT ? ROOT_REWRITE : p);

// ---------- CSV 全量导出 ----------
const writeCsv = (name, header, rows) => {
  const content = [header.join(','), ...rows.map((r) => r.map(csvEsc).join(','))].join('\n') + '\n';
  fs.writeFileSync(path.join(OUT_DIR, name), content);
};
writeCsv(
  'orig-binds.csv',
  ['user_address', 'parent_raw', 'parent_mapped', 'bound_at', 'block', 'tx_hash'],
  cache.binds.map((b) => [b.user, b.parent, mapParent(b.parent), tsToBeijing(b.ts), b.block, b.tx]),
);
writeCsv(
  'orig-purchases.csv',
  ['buyer', 'order_id', 'principal_usd', 'total_usd', 'duration_days', 'phase', 'purchased_at', 'block', 'tx_hash'],
  cache.purchases.map((p) => [p.buyer, p.orderId, p.principalUsd, p.totalUsd, p.duration, p.phase, tsToBeijing(p.ts), p.block, p.tx]),
);
writeCsv(
  'orig-genesis.csv',
  ['user_address', 'number', 'joined_at', 'block', 'tx_hash'],
  cache.genesis.map((g) => [g.user, g.number, tsToBeijing(g.ts), g.block, g.tx]),
);
console.log(`CSV 已导出到 ${OUT_DIR}/`);

// ---------- DB upsert（二选一目标：local | prod） ----------
if (DB_TARGET) {
  // .env 手动加载（prisma 只会自动载 DATABASE_URL，PROD_DATABASE_URL 要自己读）
  const envText = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
  const envVal = (key) => {
    const m = envText.match(new RegExp(`^${key}="([^"]*)"`, 'm'));
    return m ? m[1] : process.env[key];
  };
  const { PrismaClient } = await import('@prisma/client');
  const { spawn } = await import('node:child_process');
  const net = await import('node:net');

  let dbUrl;
  let tunnel = null;
  if (DB_TARGET === 'prod') {
    const raw = envVal('PROD_DATABASE_URL');
    if (!raw) throw new Error('.env 缺少 PROD_DATABASE_URL');
    const u = new URL(raw);
    const sshTarget = process.env.PROD_SSH || 'root@8.216.2.141';
    const localPort = 15432;
    console.log(`prod 目标：经 SSH 隧道 ${sshTarget} 转发 ${u.hostname}:${u.port || 5432}`);
    tunnel = spawn('ssh', ['-N', '-L', `${localPort}:${u.hostname}:${u.port || 5432}`, '-o', 'ConnectTimeout=10', '-o', 'ExitOnForwardFailure=yes', sshTarget], { stdio: 'ignore' });
    tunnel.on('error', (e) => console.error('ssh 隧道异常:', e.message));
    // 等隧道就绪
    const waitPort = () => new Promise((resolve, reject) => {
      const tryOnce = (left) => {
        const s = net.createConnection({ host: '127.0.0.1', port: localPort, timeout: 2000 });
        s.on('connect', () => { s.end(); resolve(); });
        s.on('error', () => (left > 0 ? setTimeout(() => tryOnce(left - 1), 500) : reject(new Error('SSH 隧道连接失败'))));
        s.on('timeout', () => { s.destroy(); left > 0 ? setTimeout(() => tryOnce(left - 1), 500) : reject(new Error('SSH 隧道超时')); });
      };
      tryOnce(20);
    });
    await waitPort();
    u.hostname = '127.0.0.1';
    u.port = String(localPort);
    dbUrl = u.toString();
  }

  const prisma = DB_TARGET === 'prod' ? new PrismaClient({ datasources: { db: { url: dbUrl } } }) : new PrismaClient();
  try {
    // 镜像表不存在时自动建表（如生产库首次同步；只执行本镜像迁移，不动其他）
    try {
      await prisma.$queryRawUnsafe('SELECT 1 FROM orig_bind LIMIT 1');
    } catch {
      console.log('镜像表不存在，执行 orig_chain_mirror 建表 SQL…');
      const sql = fs.readFileSync('prisma/migrations/20261225120000_orig_chain_mirror/migration.sql', 'utf8');
      for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) {
        await prisma.$executeRawUnsafe(stmt);
      }
    }
  let n = { bind: 0, purchase: 0, genesis: 0 };
  for (const b of cache.binds) {
    await prisma.orig_bind.upsert({
      where: { tx_hash_log_index: { tx_hash: b.tx, log_index: Number(b.key.split(':')[1]) } },
      create: {
        user_address: b.user, parent_address: b.parent, parent_mapped: mapParent(b.parent),
        block: b.block, tx_hash: b.tx, log_index: Number(b.key.split(':')[1]), bound_at: new Date(b.ts * 1000),
      },
      update: { parent_mapped: mapParent(b.parent) },
    });
    n.bind++;
  }
  for (const p of cache.purchases) {
    await prisma.orig_purchase.upsert({
      where: { tx_hash_log_index: { tx_hash: p.tx, log_index: Number(p.key.split(':')[1]) } },
      create: {
        buyer: p.buyer, order_id: p.orderId, principal_usd: p.principalUsd, total_usd: p.totalUsd,
        duration: p.duration, phase: p.phase, block: p.block, tx_hash: p.tx,
        log_index: Number(p.key.split(':')[1]), purchased_at: new Date(p.ts * 1000),
      },
      update: { phase: p.phase },
    });
    n.purchase++;
  }
  for (const g of cache.genesis) {
    await prisma.orig_genesis.upsert({
      where: { user_address: g.user },
      create: {
        user_address: g.user, number: g.number, block: g.block, tx_hash: g.tx,
        log_index: Number(g.key.split(':')[1]), joined_at: new Date(g.ts * 1000),
      },
      update: {},
    });
    n.genesis++;
  }
    await prisma.orig_sync_state.upsert({
      where: { id: 1 },
      create: { id: 1, last_scanned_block: cache.lastBlock },
      update: { last_scanned_block: cache.lastBlock },
    });
    console.log(`DB(${DB_TARGET}) upsert 完成: bind ${n.bind} / purchase ${n.purchase} / genesis ${n.genesis}（checkpoint ${cache.lastBlock}）`);
  } finally {
    await prisma.$disconnect();
    if (tunnel) tunnel.kill();
  }
}
