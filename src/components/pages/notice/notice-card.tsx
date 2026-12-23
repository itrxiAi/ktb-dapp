import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { noticeTypeLabels } from "./notice-data";
import type { ResolvedNoticeItem } from "@/lib/notice";
import { getUiText } from "@/utils/ui-text-server";

function ClockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="ml-[5.5px] h-[10px] w-[10px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 5.8v4.4l2.8 1.7" />
    </svg>
  );
}

export default async function NoticeCard({ notice }: { notice: ResolvedNoticeItem }) {
  const tt = await getUiText();
  const text = (value: string) => (notice.raw ? value : tt(value));
  return (
    <Link
      href={`/notice/detail?id=${notice.id}`}
      className="mb-[15px] flex w-full gap-[10px] rounded-[7px] bg-[#21234a] px-[12.5px] py-[7px] transition-opacity active:opacity-75"
    >
      <span className="block h-[120px] w-[94px] shrink-0 overflow-hidden rounded-lg shadow-[0_0_0_0.5px_rgba(230,90,220,0.6),0_0_7px_rgba(210,70,220,0.35)]">
        <Image
          src={notice.pic}
          alt={text(notice.title)}
          width={690}
          height={702}
          priority={notice.id === 1}
          className="h-full w-full object-fill"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[10px] overflow-hidden pt-[3.5px]">
        <span className="flex items-center text-[#c2cbdc]">
          <span className="flex h-[25.5px] shrink-0 items-center rounded-[4.5px] bg-[#161a47] px-[8.5px] text-[11px] leading-none text-[#4c7cf7]">
            {tt(noticeTypeLabels[notice.type])}
          </span>
          <ClockIcon />
          <span className="ml-1 whitespace-nowrap text-[10px] leading-none">
            {notice.createdAt}
          </span>
        </span>
        <span className="line-clamp-2 text-[14px] leading-normal text-white">
          {text(notice.title)}
        </span>
        <span className="mt-[4.5px] line-clamp-3 text-[11px] leading-normal text-[#c8cce2]">
          {text(notice.summary)}
        </span>
      </span>
    </Link>
  );
}
