import { ethers } from 'ethers';

const provider = new ethers.JsonRpcProvider('https://polygon-bor-rpc.publicnode.com');
const topic = ethers.id('Transfer(address,address,uint256)');
const latest = await provider.getBlockNumber();
const from = latest - 43200;

const tokens = [
  ['fUSDT', '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac', 6],
  ['KTB', '0x6fb7eebb979F6c22b75f22e99fd3a3461c867d39', 18],
];

const hits = [];
let chunks = 0, failed = 0;
for (const [name, addr, dec] of tokens) {
  // 每次 500 块，3 路并发，失败重试
  const ranges = [];
  for (let s = from; s <= latest; s += 500) ranges.push([s, Math.min(s + 499, latest)]);
  chunks += ranges.length;
  let idx = 0;
  async function worker() {
    while (idx < ranges.length) {
      const [s, e] = ranges[idx++];
      let ok = false;
      for (let retry = 0; retry < 4 && !ok; retry++) {
        try {
          const logs = await provider.getLogs({ address: addr, topics: [topic], fromBlock: s, toBlock: e });
          ok = true;
          for (const log of logs) {
            hits.push({
              token: name,
              val: ethers.formatUnits(log.data, dec),
              from: '0x' + log.topics[1].slice(26),
              to: '0x' + log.topics[2].slice(26),
              tx: log.transactionHash,
            });
          }
        } catch { await new Promise(r => setTimeout(r, 800)); }
      }
      if (!ok) failed++;
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker));
}
console.log(`扫描完整性: ${chunks - failed}/${chunks} 块区间成功${failed ? '（有' + failed + '段失败，结果不完整！）' : ''}`);
hits.sort((a, b) => parseFloat(b.val) - parseFloat(a.val));
console.log('最近24小时转账 TOP12:');
for (const h of hits.slice(0, 12)) {
  console.log(`  ${parseFloat(h.val).toLocaleString()} ${h.token}  ${h.from.slice(0,10)}→${h.to.slice(0,10)}  tx ${h.tx.slice(0,16)}…`);
}
console.log('转账总数:', hits.length);
