'use client'

import Image from 'next/image'
import { useLocale } from 'next-intl'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { useAppKitAccount } from '@reown/appkit/react'
import { useUiText } from '@/utils/use-ui-text'

type MenuChild = {
  label: string
  href: string
}

type MenuItem = {
  label: string
  icon: string
  href?: string
  comingSoon?: boolean
  children?: MenuChild[]
}

const menuItems: MenuItem[] = [
  { label: '首頁', icon: '/static/tabbar/icon1.png', href: '/' },
  { label: '儀表盤', icon: '/static/tabbar/icon2.png', href: '/dashboard' },
  { label: '帳戶', icon: '/static/common/utils/wallet.webp', href: '/my' },
  { label: '交易', icon: '/static/tabbar/icon3.png', href: '/swap' },
  {
    label: '質押',
    icon: '/static/tabbar/icon4.png',
    children: [
      { label: '活期質押', href: '/stake' },
      { label: '長期質押', href: '/stake/longterm' },
    ],
  },
  { label: '獎勵池', icon: '/static/tabbar/icon5.png', href: '/turbine' },
  { label: '邀請', icon: '/static/tabbar/icon6.png', href: '/team' },
  { label: '借貸', icon: '/static/tabbar/icon7.png', comingSoon: true },
  { label: 'K盟', icon: '/static/tabbar/icon8.png', comingSoon: true },
  { label: '全球通', icon: '/static/tabbar/icon9.png', comingSoon: true },
  { label: '全球節點', icon: '/static/tabbar/icon10.png', href: '/node' },
  { label: '公告', icon: '/static/tabbar/icon11.png', href: '/notice' },
]

function stripLocale(pathname: string, locale: string) {
  const prefix = `/${locale}`
  let path = pathname

  if (pathname === prefix) {
    path = '/'
  } else if (pathname.startsWith(`${prefix}/`)) {
    path = pathname.slice(prefix.length)
  }

  if (!path) return '/'
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1)
  return path
}

function isRouteActive(currentPath: string, href: string) {
  if (href === '/') return currentPath === '/'
  if (href === '/notice') return currentPath === '/notice' || currentPath.startsWith('/notice/')
  return currentPath === href
}

type MenuDrawerProps = {
  open: boolean
  onClose: () => void
}

export default function MenuDrawer({ open, onClose }: MenuDrawerProps) {
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname() || '/'
  const currentPath = useMemo(() => stripLocale(pathname, locale), [pathname, locale])
  const stakeRouteActive = currentPath === '/stake' || currentPath.startsWith('/stake/')
  const [stakeOpen, setStakeOpen] = useState(stakeRouteActive)
  const [toastKey, setToastKey] = useState<number | null>(null)
  const { address } = useAppKitAccount()
  const tt = useUiText()

  useEffect(() => {
    if (stakeRouteActive) setStakeOpen(true)
  }, [stakeRouteActive])

  useEffect(() => {
    if (toastKey === null) return
    const timer = window.setTimeout(() => setToastKey(null), 1800)
    return () => window.clearTimeout(timer)
  }, [toastKey])

  const localizedHref = (href: string) => (href === '/' ? `/${locale}` : `/${locale}${href}`)

  const navigateTo = (href: string) => {
    onClose()
    router.push(localizedHref(href))
  }

  const showComingSoon = () => {
    setToastKey(Date.now())
  }

  return (
    <>
      <button
        type="button"
        aria-label={tt('關閉選單')}
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={`fixed inset-0 z-20 bg-black/55 ${
          open ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
        style={{ transition: `opacity 300ms ease, visibility 0s linear ${open ? '0s' : '300ms'}` }}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={tt('主選單')}
        aria-hidden={!open}
        className={`fixed right-0 top-0 z-50 h-screen w-[207.5px] transform overflow-y-auto bg-[#1b2121] shadow-[-18px_0_42px_rgba(0,0,0,0.45)] transition-transform duration-300 ${
          open ? 'visible translate-x-0' : 'invisible translate-x-full'
        }`}
        style={{
          backgroundImage: 'url(/static/tabbar/bg.png)',
          backgroundPosition: 'center top',
          backgroundRepeat: 'no-repeat',
          backgroundSize: '100% 100%',
          transition: `transform 300ms ease, visibility 0s linear ${open ? '0s' : '300ms'}`,
        }}
      >
        <div className="flex items-center justify-center gap-[7.5px] px-[15px] pt-[13px]">
          <Image
            src="/static/logo.webp"
            alt="KTB"
            width={60}
            height={51}
            className="h-[25.5px] w-[30px]"
          />
          <div className="mt-[8px] text-[23px] font-bold leading-none text-white">KTB</div>
        </div>

        <div className="flex items-center justify-between px-[15px] pt-[13px]">
          <button
            type="button"
            aria-label={tt('返回')}
            onClick={onClose}
            className="flex h-[21px] w-[21px] items-center justify-center"
          >
            <Image
              src="/static/tabbar/back.png"
              alt=""
              width={44}
              height={31}
              className="h-auto w-[21px] object-contain"
            />
          </button>
          <div
            className="flex h-[20px] w-[76px] items-center justify-center bg-center bg-no-repeat text-[11px] leading-none text-white"
            style={{
              backgroundImage: 'url(/static/tabbar/address_bg.png)',
              backgroundSize: '100% 100%',
            }}
          >
            {address ? `${address.slice(0, 4)}...${address.slice(-4)}` : tt('未連接')}
          </div>
        </div>

        <nav className="pt-[20px]" aria-label={tt('主選單項目')}>
          {menuItems.map((item) => {
            const hasChildren = Boolean(item.children?.length)
            const childActive = item.children?.some((child) => isRouteActive(currentPath, child.href)) ?? false
            const active = item.href ? isRouteActive(currentPath, item.href) : childActive

            return (
              <div key={tt(item.label)}>
                <button
                  type="button"
                  onClick={() => {
                    if (hasChildren) {
                      setStakeOpen((value) => !value)
                      return
                    }
                    if (item.comingSoon) {
                      showComingSoon()
                      return
                    }
                    if (item.href) navigateTo(item.href)
                  }}
                  className="mt-[10px] flex h-[43.5px] w-full items-center gap-[20px] bg-center bg-no-repeat pl-[25px] text-left"
                  style={{
                    backgroundImage: `url(${active ? '/static/tabbar/sel_on.png' : '/static/tabbar/sel_off.png'})`,
                    backgroundSize: '100% 100%',
                  }}
                >
                  <Image
                    src={item.icon}
                    alt=""
                    width={15}
                    height={15}
                    className="h-[15px] w-[15px] shrink-0 object-contain"
                  />
                  <span
                    className={`text-[13px] leading-none ${
                      active ? 'font-bold text-white' : 'text-[#cbcbcb]'
                    }`}
                  >
                    {tt(item.label)}
                  </span>
                  {hasChildren ? (
                    <Image
                      src="/static/ktb/58.webp"
                      alt=""
                      width={16}
                      height={9}
                      className={`ml-auto mr-[20px] h-[4.5px] w-[8px] object-contain transition-transform duration-200 ${
                        stakeOpen ? '' : 'rotate-180'
                      }`}
                    />
                  ) : null}
                </button>

                {hasChildren && stakeOpen ? (
                  <div className="mb-[2px] ml-[27.5px] mt-[7px] flex h-[52.5px] items-stretch">
                    <div
                      aria-hidden="true"
                      className="h-[47.5px] w-[19px] shrink-0 bg-no-repeat"
                      style={{
                        backgroundImage: 'url(/static/ktb/57.webp)',
                        backgroundSize: '100% 100%',
                      }}
                    />
                    <div className="flex flex-1 flex-col">
                      {item.children?.map((child) => {
                        const submenuActive = isRouteActive(currentPath, child.href)
                        return (
                          <button
                            key={child.href}
                            type="button"
                            onClick={() => navigateTo(child.href)}
                            className={`mb-[5px] flex h-[26.25px] items-center pl-[6px] pt-[6px] text-left text-[13px] leading-none ${
                              submenuActive ? 'font-bold text-white' : 'text-[#cbcbcb]'
                            }`}
                          >
                            {tt(child.label)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
        </nav>
      </aside>

      {toastKey !== null ? (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 top-1/2 z-[70] -translate-x-1/2 -translate-y-1/2 rounded-[8px] bg-black/75 px-[18px] py-[10px] text-[14px] leading-none text-white shadow-[0_8px_28px_rgba(0,0,0,0.45)]"
        >
          {tt('即將開放')}
        </div>
      ) : null}
    </>
  )
}
