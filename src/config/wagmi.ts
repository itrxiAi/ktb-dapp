import { createConfig, http } from 'wagmi'
import { ACTIVE_CHAIN, getActiveChainRpcUrl } from '@/lib/active-chain'
// 注意：以下两个 import 只是引入模块（无副作用），不会初始化 AppKit；
// 真正触发 web3modal/walletconnect 行为的是下方 createWalletConfig() 里的
// new WagmiAdapter() + createAppKit() 调用，它们在 ENABLE_WALLET = false 时不会执行。
// （页面文件 my/page.tsx、earnings/page.tsx 本就静态引用了 @reown/appkit/react，
//   因此这些模块无论如何都会进入 bundle，此处静态引入不会增加额外副作用。）
import { createAppKit } from '@reown/appkit/react'
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi'

/**
 * ============================================================================
 * 钱包功能总开关 / WALLET MASTER SWITCH
 * ============================================================================
 * 节点业务接入后：`ENABLE_WALLET = true`；静态复刻阶段可改回 `false`
 *   - 不初始化 Reown AppKit（不会注入 web3modal / walletconnect 网络请求，
 *     也不会弹出 Switch Network 强制切链弹窗）
 *   - wagmi 使用「无连接器」的 inert 配置：不发现 MetaMask 等注入钱包、
 *     不连接、不切链、不监听账户变化，仅为 useSignMessage 等 wagmi hook
 *     提供必需的 React context，保证页面正常渲染
 *
 * `true` 时恢复完整的 Reown AppKit + WagmiAdapter 行为
 * （下方 createWalletConfig() 保留了原始初始化逻辑，无需改动其他文件）
 * ============================================================================
 */
export const ENABLE_WALLET = true

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || '46503a41ae74872361114a0403da7f10'
const chainRpcUrl = getActiveChainRpcUrl()

/**
 * 静态复刻阶段的 inert wagmi 配置：
 * - connectors: [] + multiInjectedProviderDiscovery: false
 *   => wagmi 完全不感知任何钱包（包括已连接的 MetaMask）
 * - ssr: true => 不在服务端做存储水合，客户端也不会自动 reconnect
 *   （且即使 reconnect 也没有任何连接器可用，等于 no-op）
 */
function createStaticConfig() {
  return createConfig({
    chains: [ACTIVE_CHAIN],
    connectors: [],
    multiInjectedProviderDiscovery: false,
    ssr: true,
    transports: {
      [ACTIVE_CHAIN.id]: http(chainRpcUrl)
    }
  })
}

/**
 * 业务恢复时的完整初始化逻辑（原始代码，原样保留）。
 * 仅在 ENABLE_WALLET = true 时执行。
 *
 * 注意：createAppKit 必须在模块初始化时同步调用一次，
 * 它会注册全局 modal 单例并启动 web3modal/walletconnect 网络活动，
 * 这正是静态复刻阶段要禁用的行为。
 */
function createWalletConfig() {
  const metadata = {
    name: 'KTB',
    description: 'KTB DApp on Polygon',
    url: typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'),
    icons: ['/favicon.ico']
  }

  const networks = [ACTIVE_CHAIN]

  const wagmiAdapter = new WagmiAdapter({
    networks,
    projectId,
    transports: chainRpcUrl ? { [ACTIVE_CHAIN.id]: http(chainRpcUrl) } : undefined
  })

  createAppKit({
    adapters: [wagmiAdapter],
    networks: [ACTIVE_CHAIN],
    projectId,
    metadata,
    features: {
      analytics: false
    }
  })

  return wagmiAdapter.wagmiConfig
}

/* ----------------------------------------------------------------------------
 * 原始实现（静态复刻前）存档 —— 与 createWalletConfig() 内容一致，仅供对照：
 *
 * import { createAppKit } from '@reown/appkit/react'
 * import { WagmiAdapter } from '@reown/appkit-adapter-wagmi'
 * ...
 * const wagmiAdapter = new WagmiAdapter({ networks, projectId, transports })
 * createAppKit({ adapters: [wagmiAdapter], networks: [ACTIVE_CHAIN], projectId, metadata, ... })
 * export const config = wagmiAdapter.wagmiConfig
 * ------------------------------------------------------------------------- */

export const config = ENABLE_WALLET ? createWalletConfig() : createStaticConfig()
