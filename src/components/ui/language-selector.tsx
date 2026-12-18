'use client'

import { useState, useRef, useEffect } from 'react'
import Image from 'next/image'
import { useRouter, usePathname } from '@/i18n/navigation'
import { useLocale } from 'next-intl'
import { routing } from '@/i18n/routing'
import globeIcon from '@/public/images/globe-icon.svg'
import enFlag from '@/public/images/flags/en.svg'
import jaFlag from '@/public/images/flags/ja.svg'
import koFlag from '@/public/images/flags/ko.svg'
import deFlag from '@/public/images/flags/de.svg'
import frFlag from '@/public/images/flags/fr.svg'
import msFlag from '@/public/images/flags/ms.svg'
import hiFlag from '@/public/images/flags/hi.svg'
import viFlag from '@/public/images/flags/vi.svg'
import zhHkFlag from '@/public/images/flags/zh-HK.svg'
import zhTwFlag from '@/public/images/flags/zh-TW.svg'

type Locale = (typeof routing.locales)[number];

const languageMap: Record<Locale, { name: string; flag: any }> = {
  en: { name: 'English', flag: enFlag },
  ja: { name: '日本語', flag: jaFlag },
  ko: { name: '한국어', flag: koFlag },
  de: { name: 'Deutsch', flag: deFlag },
  fr: { name: 'Français', flag: frFlag },
  ms: { name: 'Bahasa Melayu', flag: msFlag },
  hi: { name: 'हिन्दी', flag: hiFlag },
  vi: { name: 'Tiếng Việt', flag: viFlag },
  'zh-HK': { name: '繁體中文（香港）', flag: zhHkFlag },
  'zh-TW': { name: '繁體中文（台灣）', flag: zhTwFlag },
}

export default function LanguageSelector() {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const currentLocale = useLocale() as Locale
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) setIsOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const switchLanguage = (locale: Locale) => {
    if (locale !== currentLocale) router.push(pathname, { locale })
    setIsOpen(false)
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <div className="w-6 h-6 cursor-pointer" onClick={() => setIsOpen(!isOpen)}>
        <Image src={globeIcon} alt="Language" width={20} height={20} />
      </div>
      {isOpen && (
        <div className="absolute right-0 z-50 mt-2 max-h-96 w-56 overflow-y-auto rounded-md border border-gray-700 bg-black shadow-lg">
          <div className="py-1">
            {routing.locales.map((locale) => (
              <button key={locale} className={`flex w-full items-center px-4 py-2 text-sm ${locale === currentLocale ? 'bg-gray-800 text-white' : 'text-gray-300 hover:bg-gray-800'}`} onClick={() => switchLanguage(locale)}>
                <Image src={languageMap[locale].flag} alt={locale} width={20} height={20} className="mr-2" />
                {languageMap[locale].name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
