// 注入到页面的 mock EIP-1193 provider
// window.__TEST_WALLET_ADDRESS 由 playwright 在注入前设置
(() => {
  const addr = window.__TEST_WALLET_ADDRESS;
  const SIGNER = 'http://127.0.0.1:9876';
  const RPC = 'https://polygon.drpc.org';

  async function signerPost(path, payload) {
    const r = await fetch(`${SIGNER}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j;
  }

  async function rpcForward(method, params) {
    const r = await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error.message);
    return j.result;
  }

  const listeners = {};

  window.ethereum = {
    isMetaMask: true,
    isKTBTestWallet: true,
    selectedAddress: addr,
    chainId: '0x89',
    networkVersion: '137',
    _events: listeners,
    on(evt, cb) { (listeners[evt] = listeners[evt] ?? []).push(cb); return this; },
    removeListener() { return this; },
    async request({ method, params }) {
      switch (method) {
        case 'eth_requestAccounts':
        case 'eth_accounts':
          return [addr];
        case 'eth_chainId':
          return '0x89';
        case 'net_version':
          return '137';
        case 'wallet_switchEthereumChain':
        case 'wallet_addEthereumChain':
          return null; // 假装已切换成功（我们就在 137）
        case 'personal_sign': {
          // 参数顺序 [message, address]
          const [message, from] = params;
          const { signature } = await signerPost('/sign', { from: from ?? addr, message });
          return signature;
        }
        case 'eth_sign': {
          const [from, message] = params;
          const { signature } = await signerPost('/sign', { from: from ?? addr, message });
          return signature;
        }
        case 'eth_sendTransaction': {
          const [tx] = params;
          // 测试观测：把前端构造的交易参数原文打出来（用 error 级别穿透测试过滤器）
          console.error('[TX-CAPTURE]' + JSON.stringify({ to: tx.to, value: tx.value, data: tx.data ? tx.data.slice(0, 200) : null, from: tx.from }));
          const { hash, error } = await signerPost('/sendTx', { from: tx.from ?? addr, tx });
          if (error) throw new Error(error);
          return hash;
        }
        case 'eth_call': {
          const [tx, block] = params;
          return await rpcForward('eth_call', [tx, block ?? 'latest']);
        }
        case 'eth_estimateGas':
          return await rpcForward('eth_estimateGas', params);
        case 'eth_getBalance':
        case 'eth_blockNumber':
        case 'eth_getTransactionReceipt':
        case 'eth_getTransactionByHash':
        case 'eth_gasPrice':
        case 'eth_maxPriorityFeePerGas':
        case 'eth_feeHistory':
        case 'eth_getCode':
        case 'eth_getBlockByNumber':
        case 'eth_getBlockByHash':
        case 'eth_syncing':
        case 'eth_getTransactionCount':
        case 'eth_getLogs':
          return await rpcForward(method, params);
        case 'wallet_requestPermissions':
        case 'wallet_getPermissions':
          return [];
        case 'eth_coinbase':
          return addr;
        default:
          // 未知方法一律转发 RPC 试试
          try { return await rpcForward(method, params ?? []); }
          catch { throw new Error(`unsupported method ${method}`); }
      }
    },
  };
  // EIP-6963 也广播一下，部分钱包检测走这个
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
    detail: Object.freeze({
      info: { uuid: 'test-wallet-uuid', name: 'MetaMask', icon: 'data:image/svg+xml,<svg/>', rdns: 'io.metamask' },
      provider: window.ethereum,
    }),
  }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();
  window.dispatchEvent(new Event('ethereum#initialized'));
})();
