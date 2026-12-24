'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { usePathname, useRouter } from '@/i18n/navigation'
import { routing } from '@/i18n/routing'

type Locale = (typeof routing.locales)[number]

const languages: Array<{ locale: Locale; shortCode: string; name: string; icon: string }> = [
  { locale: 'zh-HK', shortCode: 'cht', name: '繁體中文', icon: '/static/common/lang/cht.webp' },
  { locale: 'zh-TW', shortCode: 'tw', name: '台語', icon: '/static/common/lang/cht.webp' },
  { locale: 'en', shortCode: 'en', name: 'English', icon: '/static/common/lang/en.webp' },
  { locale: 'ja', shortCode: 'jp', name: '日本語', icon: '/static/common/lang/jp.webp' },
  { locale: 'ko', shortCode: 'kor', name: '한국어', icon: '/static/common/lang/kor.webp' },
  { locale: 'vi', shortCode: 'vn', name: 'Vièt Na/m', icon: '/static/common/lang/vn.webp' },
  { locale: 'fr', shortCode: 'fr', name: 'Français', icon: '/static/common/lang/fr.webp' },
  { locale: 'de', shortCode: 'de', name: 'Deutsch', icon: '/static/common/lang/de.webp' },
  { locale: 'hi', shortCode: 'hi', name: 'Hindi (हिंदी)', icon: '/static/common/lang/hi.webp' },
  { locale: 'ms', shortCode: 'ms', name: 'Bahasa Melayu', icon: '/static/common/lang/ms.webp' },
]

export default function LanguageSwitcher() {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const currentLocale = useLocale() as Locale
  const router = useRouter()
  const pathname = usePathname()
  const currentLanguage = languages.find((language) => language.locale === currentLocale) || languages[0]

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  const switchLanguage = (locale: Locale) => {
    if (locale !== currentLocale) {
      const query = typeof window !== 'undefined' ? window.location.search : ''
      router.push(`${pathname}${query}`, { locale })
    }
    setOpen(false)
  }

  return (
    <div ref={rootRef} className="relative z-[88] inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label="Select language"
        onClick={() => setOpen((value) => !value)}
        className="box-border flex h-[1.8125rem] min-w-[3.125rem] items-center justify-center gap-[0.4688rem] rounded-[0.8125rem] border-[0.5px] border-[#613ae3] px-[0.5rem] py-[0.1875rem] text-white"
      >
        <span className="text-[0.5625rem] leading-none">{currentLanguage.shortCode}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 9 5"
          className={`h-[0.2813rem] w-[0.5313rem] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          fill="none"
        >
          <path d="M1 1L4.5 4L8 1" stroke="white" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div
        role="listbox"
        aria-label="Language list"
        className={`absolute left-1/2 top-[calc(100%+0.4688rem)] z-[888] max-h-[12.5rem] w-[7.7813rem] min-w-full -translate-x-1/2 overflow-y-auto rounded-[0.7813rem] bg-[rgba(38,26,7,0.8)] px-[0.8438rem] pt-[0.8438rem] shadow-[0_0.625rem_1.875rem_rgba(0,0,0,0.45)] backdrop-blur-sm transition-all duration-200 ${
          open
            ? 'visible translate-y-0 opacity-100'
            : 'invisible -translate-y-[0.3125rem] opacity-0'
        }`}
      >
        {languages.map((language) => (
          <button
            key={language.locale}
            type="button"
            role="option"
            aria-selected={language.locale === currentLocale}
            onClick={() => switchLanguage(language.locale)}
            className="mb-[0.8125rem] flex w-full items-center gap-[1.0313rem] text-left"
          >
            <Image
              src={language.icon}
              alt=""
              width={29}
              height={29}
              className="h-[1.8125rem] w-[1.8125rem] min-w-[1.8125rem] rounded-full object-cover"
            />
            <span
              className={`text-[0.75rem] leading-[1.25] ${
                language.locale === currentLocale ? 'font-medium text-white' : 'text-[#c8cce2]'
              }`}
            >
              {language.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
