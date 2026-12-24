'use client'

import { Suspense, useEffect } from 'react'
import Theme from '../theme-provider'
import AOS from 'aos'
import 'aos/dist/aos.css'
import '../globals.css'
import SiteHeader from '@/components/layout/site-header'
import { usePathname } from '@/i18n/navigation'
import { useSearchParams } from 'next/navigation'
import { WalletRefProvider } from '@/components/ui/wallet-ref'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { WagmiProvider } from 'wagmi'
import { config } from '@/config/wagmi'
import { normalizeReferrerAddressInput, REFERRER_STORAGE_KEY } from '@/utils/login'
import ComingSoonToastHost from '@/components/ui/coming-soon'

/* ============================================================================
 * 静态复刻阶段说明（重要）
 * ----------------------------------------------------------------------------
 * 钱包中立化已全部收敛到 src/config/wagmi.ts 的 `ENABLE_WALLET` 开关：
 *
 *   ENABLE_WALLET = true（当前，节点业务已接入）；静态复刻阶段为 false
 *     - 不执行 createAppKit / new WagmiAdapter —— 没有 web3modal /
 *       walletconnect 网络请求，没有 Switch Network 强制切链弹窗，
 *       也不会劫持客户端导航
 *     - 导出的 config 是无连接器的 inert wagmi 配置
 *
 *   ENABLE_WALLET = true（业务接入时）
 *     - 恢复 Reown AppKit 初始化，本文件无需任何改动
 *
 * 为什么静态阶段仍保留 WagmiProvider / QueryClientProvider / WalletRefProvider？
 *   - 页面文件（不允许改动）如 my/page.tsx 在顶层调用 wagmi 的
 *     useSignMessage()，缺少 WagmiProvider 会直接抛错导致整页崩溃；
 *     保留 provider + inert config 后，这些 hook 只是返回永不触发的 mutation 对象
 *   - WalletRefProvider 只是纯 React ref context，本身无任何钱包行为
 *     （真正触发钱包行为的是 useWalletConnector，已在 wallet-ref.tsx 中做静态降级）
 *
 * 原始 provider 链结构与此完全一致，恢复业务时无需改动本文件。
 * ========================================================================== */

function ReferralCapture() {
  const searchParams = useSearchParams()

  useEffect(() => {
    const ref = searchParams.get('ref')
    if (!ref) return
    try {
      localStorage.setItem(REFERRER_STORAGE_KEY, normalizeReferrerAddressInput(ref))
    } catch {
      localStorage.removeItem(REFERRER_STORAGE_KEY)
    }
  }, [searchParams])

  return null
}

export default function ClientLayout({
  children,
}: {
  children: React.ReactNode
}) {
  useEffect(() => {
    AOS.init({
      once: true,
      disable: 'phone',
      duration: 600,
      easing: 'ease-out-sine',
    })
  })

  // Create a client for React Query
  const queryClient = new QueryClient()

  // 参考站的公告列表/详情页是不显示全局头部的子页面，仅有自己的返回栏
  const pathname = usePathname()
  const hideSiteHeader = pathname === '/notice' || pathname.startsWith('/notice/')

  return (
    <Theme>
      <WagmiProvider config={config}>
        <QueryClientProvider client={queryClient}>
          <WalletRefProvider>
            <Suspense fallback={null}><ReferralCapture /></Suspense>
            <div className="ktb-app-shell relative flex min-h-screen flex-col overflow-x-hidden text-white">
              {!hideSiteHeader && <SiteHeader />}
              <main className="grow">
                {children}
              </main>
              <ComingSoonToastHost />
            </div>
          </WalletRefProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </Theme>
  )
}
