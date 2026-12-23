// 本地签名服务器：用测试私钥提供签名/交易构建/广播
// 浏览器里的 mock provider 通过 HTTP 调用它
// 用法: node e2e-browser/signer-server.mjs  (监听 127.0.0.1:9876)
import { createServer } from 'http';
import { ethers } from '../contracts/node_modules/ethers/lib.commonjs/index.js';
import fs from 'fs';

const data = JSON.parse(fs.readFileSync('./test-wallets.json', 'utf8'));
const RPC = process.env.POLYGON_RPC ?? 'https://polygon.drpc.org';
const provider = new ethers.JsonRpcProvider(RPC);
const wallets = {};
for (const [role, w] of Object.entries(data.wallets)) {
  wallets[w.address.toLowerCase()] = new ethers.Wallet(w.privateKey, provider);
}

function json(res, obj, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type',
  });
  res.end(JSON.stringify(obj));
}

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST,GET' }); return res.end(); }
  if (req.method !== 'POST') return json(res, { error: 'POST only' }, 405);
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    const payload = JSON.parse(body);
    console.log(`[${new Date().toISOString().slice(11,19)}] ${req.url} from=${(payload.from??'').slice(0,10)}`);
    const w = wallets[(payload.from ?? '').toLowerCase()];
    if (!w) return json(res, { error: `unknown address ${payload.from}` }, 400);

    if (req.url === '/sign') {
      // personal_sign: 参数是 [message, address]；message 可能是 hex 或 utf8
      let msg = payload.message;
      if (/^0x[0-9a-fA-F]+$/.test(msg)) {
        try { msg = ethers.toUtf8String(msg); } catch { /* 保持 hex，按 bytes 签 */ }
      }
      const signature = await w.signMessage(msg);
      return json(res, { signature });
    }

    if (req.url === '/sendTx') {
      const tx = {
        to: payload.tx.to,
        data: payload.tx.data ?? '0x',
        value: payload.tx.value ? BigInt(payload.tx.value) : 0n,
      };
      const resp = await w.sendTransaction(tx);
      return json(res, { hash: resp.hash });
    }

    if (req.url === '/call') {
      const result = await provider.call({ to: payload.tx.to, data: payload.tx.data, from: payload.tx.from, value: payload.tx.value ? BigInt(payload.tx.value) : 0n });
      return json(res, { result });
    }

    return json(res, { error: 'unknown endpoint' }, 404);
  } catch (e) {
    console.log('  ERR:', (e.message ?? String(e)).slice(0, 150));
    return json(res, { error: (e.message ?? String(e)).slice(0, 300) }, 500);
  }
});
server.listen(9876, '127.0.0.1', () => console.log('signer server on 127.0.0.1:9876, wallets:', Object.keys(wallets).length));
