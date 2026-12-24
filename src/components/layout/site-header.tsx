'use client'

import Image from 'next/image'
import { Suspense, useEffect, useState } from 'react'
import ConnectWallet from '@/components/connect-wallet'
import LanguageSwitcher from './language-switcher'
import MenuDrawer from './menu-drawer'
import { useUiText } from '@/utils/use-ui-text'

/**
 * KTB reference-site shell header: brand, visual language selector,
 * wallet connection, and the right drawer trigger.
 */
export default function SiteHeader() {
  const tt = useUiText()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('keydown', handleEscape)
    return () => {
      document.body.style.overflow = originalOverflow
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuOpen])

  return (
    <>
      <header className="relative z-30 box-border flex h-[3.5625rem] w-full items-center justify-between bg-[rgba(8,7,20,0.01)] px-[0.9375rem] py-[0.875rem] text-white">
        <div className="flex min-w-0 items-center gap-[0.4688rem]">
          <Image
            src="/static/logo.webp"
            alt="KTB"
            width={60}
            height={51}
            priority
            className="h-[1.5938rem] w-[1.875rem] shrink-0"
          />
          <div className="min-w-0 leading-none">
            <div className="text-[1.4375rem] font-bold leading-[0.95] text-white">KTB</div>
            <div className="mt-[0.0625rem] whitespace-nowrap text-[0.3125rem] leading-[1.2] text-[#c9c3fa]">
              BUILD THE FUTURE TOGETHER
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-[0.5625rem]">
          <LanguageSwitcher />

          <Suspense fallback={null}>
            <ConnectWallet size="small" />
          </Suspense>

          <button
            type="button"
            aria-label={tt('開啟選單')}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            className="flex h-[1.8125rem] w-[1.625rem] items-center justify-center"
          >
            <Image
              src="/static/common/utils/menu.webp"
              alt=""
              width={44}
              height={32}
              className="h-[1rem] w-[1.375rem] object-contain"
            />
          </button>
        </div>
      </header>

      <MenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  )
}
