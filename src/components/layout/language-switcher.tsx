'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'

const languages = [
  { code: 'cht', name: '繁體中文', icon: '/static/common/lang/cht.webp' },
  { code: 'tw', name: '台語', icon: '/static/common/lang/cht.webp' },
  { code: 'en', name: 'English', icon: '/static/common/lang/en.webp' },
  { code: 'jp', name: '日本語', icon: '/static/common/lang/jp.webp' },
  { code: 'kor', name: '한국어', icon: '/static/common/lang/kor.webp' },
  { code: 'vn', name: 'Vièt Na/m', icon: '/static/common/lang/vn.webp' },
  { code: 'fr', name: 'Français', icon: '/static/common/lang/fr.webp' },
  { code: 'de', name: 'Deutsch', icon: '/static/common/lang/de.webp' },
  { code: 'hi', name: 'Hindi (हिंदी)', icon: '/static/common/lang/hi.webp' },
  { code: 'ms', name: 'Bahasa Melayu', icon: '/static/common/lang/ms.webp' },
] as const

/**
 * Visual-only language selector copied from the reference header.
 * It intentionally does not change the active next-intl locale.
 */
export default function LanguageSwitcher() {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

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

  return (
    <div ref={rootRef} className="relative z-[88] inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label="選擇語言"
        onClick={() => setOpen((value) => !value)}
        className="box-border flex h-[29px] min-w-[50px] items-center justify-center gap-[7.5px] rounded-[13px] border-[0.5px] border-[#613ae3] px-[8px] py-[3px] text-white"
      >
        <span className="text-[9px] leading-none">cht</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 9 5"
          className={`h-[4.5px] w-[8.5px] transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          fill="none"
        >
          <path d="M1 1L4.5 4L8 1" stroke="white" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div
        role="listbox"
        aria-label="語言列表"
        className={`absolute left-1/2 top-[calc(100%+7.5px)] z-[888] max-h-[200px] w-[124.5px] min-w-full -translate-x-1/2 overflow-y-auto rounded-[12.5px] bg-[rgba(38,26,7,0.8)] px-[13.5px] pt-[13.5px] shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-sm transition-all duration-200 ${
          open
            ? 'visible translate-y-0 opacity-100'
            : 'invisible -translate-y-[5px] opacity-0'
        }`}
      >
        {languages.map((language, index) => (
          <button
            key={language.code}
            type="button"
            role="option"
            aria-selected={language.code === 'cht'}
            onClick={() => setOpen(false)}
            className="mb-[13px] flex w-full items-center gap-[16.5px] text-left"
          >
            <Image
              src={language.icon}
              alt=""
              width={29}
              height={29}
              className="h-[29px] w-[29px] min-w-[29px] rounded-full object-cover"
            />
            <span
              className={`text-[12px] leading-[1.25] ${
                index === 0 ? 'font-medium text-white' : 'text-[#c8cce2]'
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
