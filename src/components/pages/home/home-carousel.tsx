"use client";

import { useState } from "react";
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

const slides: BannerSlide[] = [
  {
    tag: "限時活動",
    title: "創世節點火熱認購",
    subtitle: "前300名享3%賣稅分紅",
    titleClassName: "text-[37.5px]",
    subtitleMode: "badge",
    image: "/assets/2-C_XnqLN5.png",
    artwork: "genesis",
  },
  {
    tag: "高收益",
    title: "質押180天享浮動收益",
    subtitle: "每日9點準時釋放",
    titleClassName: "text-[31px]",
    subtitleMode: "text",
    image: "/assets/33-j2PBuuK0.png",
    artwork: "yield",
  },
  {
    tag: "團隊激勵",
    title: "動態推廣收益35%-130%",
    subtitle: "團隊級別越高收益越高",
    titleClassName: "text-[28px]",
    subtitleMode: "text",
    image: "/assets/35-Bm_lFEyg.png",
    artwork: "team",
  },
];

function SlideIcon({ artwork }: { artwork: BannerSlide["artwork"] }) {
  if (artwork === "yield") return <YieldIcon className="h-[13px] w-[13px] shrink-0" />;
  if (artwork === "team") return <TeamIcon className="h-[13px] w-[13px] shrink-0" />;
  return <FlameIcon className="h-[13px] w-[12px] shrink-0" />;
}

function SlideBackground({ slide }: { slide: BannerSlide }) {
  return <img src={slide.image} alt="" draggable={false} className="absolute inset-0 h-full w-full object-fill" />;
}

export default function HomeCarousel() {
  const [active, setActive] = useState(0);

  return (
    <section className="relative aspect-[345/351] w-full overflow-hidden rounded-[14px]" aria-label="首頁活動輪播">
      <div
        className="flex h-full transition-transform duration-500 ease-out"
        style={{ transform: `translateX(-${active * 100}%)` }}
      >
        {slides.map((slide, index) => (
          <div
            key={slide.tag}
            role="button"
            tabIndex={active === index ? 0 : -1}
            aria-label={`切換到第 ${((index + 1) % slides.length) + 1} 張活動圖`}
            onClick={() => setActive((current) => (current + 1) % slides.length)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setActive((current) => (current + 1) % slides.length);
              }
            }}
            className="relative block h-full w-full shrink-0 cursor-pointer overflow-hidden rounded-[14px] text-left"
          >
            <SlideBackground slide={slide} />
            <div className="relative z-[2] h-full px-4 pt-[21px]">
              <div className="flex w-fit items-center gap-[5px] rounded-[10px] bg-[linear-gradient(90deg,#f34efa_0%,#3d24f8_100%)] px-[10px] py-1 text-xs font-normal text-white">
                <SlideIcon artwork={slide.artwork} />
                <span>{slide.tag}</span>
              </div>
              <h2 className={`${slide.titleClassName} mt-[3px] font-black leading-[1.08] text-white`}>
                {slide.title}
              </h2>
              {slide.subtitleMode === "badge" ? (
                <div className="mt-[10.5px] w-fit rounded-[6.5px] bg-[#ac09fc] px-[13px] py-[6.5px] text-[13px] font-bold text-white">
                  {slide.subtitle}
                </div>
              ) : (
                <div className={`${slide.artwork === "yield" ? "mt-3" : "mt-[5px]"} text-left text-[13px] font-bold text-white`}>
                  {slide.subtitle}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="absolute bottom-[10px] left-1/2 z-[3] flex -translate-x-1/2 items-center gap-2">
        {slides.map((slide, index) => (
          <button
            key={slide.tag}
            type="button"
            aria-label={`第 ${index + 1} 張`}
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
