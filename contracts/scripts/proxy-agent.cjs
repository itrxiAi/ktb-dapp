// 全局代理注入：让所有 undici 请求（含 Node fetch、hardhat-verify）走 HTTP(S)_PROXY
// 用法: NODE_OPTIONS="--require ./scripts/proxy-agent.cjs" HTTPS_PROXY=http://127.0.0.1:7890 npx hardhat run ...
try {
  const { setGlobalDispatcher, ProxyAgent } = require('undici');
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (proxy) {
    setGlobalDispatcher(new ProxyAgent(proxy));
    console.log(`[proxy-agent] 全局代理已启用: ${proxy}`);
  }
} catch (e) {
  console.warn('[proxy-agent] 代理注入失败:', e.message);
}
