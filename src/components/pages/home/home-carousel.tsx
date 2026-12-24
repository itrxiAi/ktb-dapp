"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useUiText } from "@/utils/use-ui-text";
import { FlameIcon, TeamIcon, YieldIcon } from "./icons";

type BannerSlide = {
  tag: string;
  title: string;
  subtitle: string;
  titleClassName: string;
  subtitleMode: "badge" | "text";
  image: string;
  artwork: "genesis" | "yield" | "team";
};

type SlideOverride = {
  image?: string;
  tag?: string;
  title?: string;
  subtitle?: string;
  link?: string;
};

type ResolvedSlide = BannerSlide & {
  link?: string;
  rawText?: boolean;
};

function SlideIcon({ artwork }: { artwork: BannerSlide["artwork"] }) {
  if (artwork === "yield") return <YieldIcon className="h-[0.8125rem] w-[0.8125rem] shrink-0" />;
  if (artwork === "team") return <TeamIcon className="h-[0.8125rem] w-[0.8125rem] shrink-0" />;
  return <FlameIcon className="h-[0.8125rem] w-[0.75rem] shrink-0" />;
}

function SlideBackground({ slide }: { slide: BannerSlide }) {
  return <img src={slide.image} alt="" draggable={false} className="absolute inset-0 h-full w-full object-fill" />;
}

export default function HomeCarousel() {
  const tt = useUiText();
  const locale = useLocale();
  const isChineseLocale = locale.startsWith("zh");
  const [active, setActive] = useState(0);
  const [overrides, setOverrides] = useState<Record<string, SlideOverride>>({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/banners")
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled && json?.data && typeof json.data === "object") {
          setOverrides(json.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const baseSlides: BannerSlide[] = [
    {
      tag: "限時活動",
      title: "創世節點火熱認購",
      subtitle: "前300名享3%賣稅分紅",
      titleClassName: "text-[2.3438rem]",
      subtitleMode: "badge",
      image: "/assets/2-C_XnqLN5.png",
      artwork: "genesis",
    },
    {
      tag: "高收益",
      title: "質押180天享浮動收益",
      subtitle: "每日9點準時釋放",
      titleClassName: "text-[1.9375rem]",
      subtitleMode: "text",
      image: "/assets/33-j2PBuuK0.png",
      artwork: "yield",
    },
    {
      tag: "團隊激勵",
      title: "動態推廣收益35%-130%",
      subtitle: "團隊級別越高收益越高",
      titleClassName: "text-[1.75rem]",
      subtitleMode: "text",
      image: "/assets/35-Bm_lFEyg.png",
      artwork: "team",
    },
  ];

  const slides: ResolvedSlide[] = baseSlides.map((slide) => {
    const override = overrides[slide.artwork];
    if (!override) return slide;
    const hasText = !!(override.tag || override.title || override.subtitle);
    return {
      ...slide,
      image: override.image || slide.image,
      tag: override.tag || slide.tag,
      title: override.title || slide.title,
      subtitle: override.subtitle || slide.subtitle,
      link: override.link || undefined,
      rawText: hasText,
    };
  });

  return (
    <section className="relative aspect-[345/351] w-full overflow-hidden rounded-[0.875rem]" aria-label={tt("首頁活動輪播")}>
      <div
        className="flex h-full transition-transform duration-500 ease-out"
        style={{ transform: `translateX(-${active * 100}%)` }}
      >
        {slides.map((slide, index) => (
          <div
            key={slide.artwork}
            role="button"
            tabIndex={active === index ? 0 : -1}
            aria-label={tt("切換到第 {index} 張活動圖", { index: ((index + 1) % slides.length) + 1 })}
            onClick={() => setActive((current) => (current + 1) % slides.length)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setActive((current) => (current + 1) % slides.length);
              }
            }}
            className="relative block h-full w-full shrink-0 cursor-pointer overflow-hidden rounded-[0.875rem] text-left"
          >
            <SlideBackground slide={slide} />
            <div className="relative z-[2] h-full px-4 pt-[1.3125rem]">
              <div className="flex w-fit items-center gap-[0.3125rem] rounded-[0.625rem] bg-[linear-gradient(90deg,#f34efa_0%,#3d24f8_100%)] px-[0.625rem] py-1 text-xs font-normal text-white">
                <SlideIcon artwork={slide.artwork} />
                <span>{slide.rawText ? slide.tag : tt(slide.tag)}</span>
              </div>
              <h2 className={`${isChineseLocale ? slide.titleClassName : "max-w-[18.125rem] text-[1.5rem]"} mt-[0.1875rem] font-black leading-[1.08] text-white`}>
                {slide.rawText ? slide.title : tt(slide.title)}
              </h2>
              {slide.subtitleMode === "badge" ? (
                <div className="mt-[0.6563rem] w-fit rounded-[0.4063rem] bg-[#ac09fc] px-[0.8125rem] py-[0.4063rem] text-[0.8125rem] font-bold text-white">
                  {slide.rawText ? slide.subtitle : tt(slide.subtitle)}
                </div>
              ) : (
                <div className={`${slide.artwork === "yield" ? "mt-3" : "mt-[0.3125rem]"} text-left text-[0.8125rem] font-bold text-white`}>
                  {slide.rawText ? slide.subtitle : tt(slide.subtitle)}
                </div>
              )}
            </div>
            {slide.link && (
              <a
                href={slide.link}
                target="_blank"
                rel="noreferrer"
                aria-label={slide.rawText ? slide.title : tt(slide.title)}
                className="absolute inset-0 z-[3]"
                onClick={(event) => event.stopPropagation()}
              />
            )}
          </div>
        ))}
      </div>

      <div className="absolute bottom-[0.625rem] left-1/2 z-[3] flex -translate-x-1/2 items-center gap-2">
        {slides.map((slide, index) => (
          <button
            key={slide.artwork}
            type="button"
            aria-label={tt("第 {index} 張", { index: index + 1 })}
            aria-current={active === index}
            onClick={(event) => {
              event.stopPropagation();
              setActive(index);
            }}
            className={`h-2 w-2 rounded-full transition-colors ${active === index ? "bg-white" : "bg-black/35"}`}
          />
        ))}
      </div>
    </section>
  );
}
