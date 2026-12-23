import { ethers } from 'ethers';

const provider = new ethers.JsonRpcProvider('https://polygon.drpc.org');
const topic = ethers.id('Transfer(address,address,uint256)');
const latest = await provider.getBlockNumber();
// 扫最近约 1 天（polygon ~2s/块 → 43200 块）
const DAY = 43200;
const from = latest - DAY;

const tokens = {
  'fUSDT(6位)': { addr: '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac', dec: 6 },
  'KTB(18位)': { addr: '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39', dec: 18 },
};

const hits = [];
// 并发扫描
async function scanToken(name, addr, dec) {
  const ranges = [];
  for (let s = from; s <= latest; s += 100) ranges.push([s, Math.min(s + 99, latest)]);
  let idx = 0;
  async function worker() {
    while (idx < ranges.length) {
      const [s, e] = ranges[idx++];
      try {
        const logs = await provider.getLogs({ address: addr, topics: [topic], fromBlock: s, toBlock: e });
        for (const log of logs) {
          const val = Number(ethers.formatUnits(log.data, dec));
          if (val >= 1) { // 全部收集
            hits.push({
              token: name, val,
              from: '0x' + log.topics[1].slice(26),
              to: '0x' + log.topics[2].slice(26),
              tx: log.transactionHash,
            });
          }
        }
      } catch {}
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
}
await Promise.all(Object.entries(tokens).map(([n, t]) => scanToken(n, t.addr, t.dec)));
console.log('最近24小时全部转账(按金额排序):');
for (const h of hits.sort((a, b) => b.val - a.val).slice(0, 15)) {
  console.log(`  ${h.val.toLocaleString()} ${h.token}  ${h.from.slice(0,10)}… → ${h.to.slice(0,10)}…  tx ${h.tx.slice(0,14)}…`);
}
if (!hits.length) console.log('  (无)');
