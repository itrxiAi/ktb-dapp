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
      className="ml-[0.3438rem] h-[0.625rem] w-[0.625rem] shrink-0"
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
      className="mb-[0.9375rem] flex w-full gap-[0.625rem] rounded-[0.4375rem] bg-[#21234a] px-[0.7813rem] py-[0.4375rem] transition-opacity active:opacity-75"
    >
      <span className="block h-[7.5rem] w-[5.875rem] shrink-0 overflow-hidden rounded-lg shadow-[0_0_0_0.0313rem_rgba(230,90,220,0.6),0_0_0.4375rem_rgba(210,70,220,0.35)]">
        <Image
          src={notice.pic}
          alt={text(notice.title)}
          width={690}
          height={702}
          priority={notice.id === 1}
          className="h-full w-full object-fill"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[0.625rem] overflow-hidden pt-[0.2188rem]">
        <span className="flex items-center text-[#c2cbdc]">
          <span className="flex h-[1.5938rem] shrink-0 items-center rounded-[0.2813rem] bg-[#161a47] px-[0.5313rem] text-[0.6875rem] leading-none text-[#4c7cf7]">
            {tt(noticeTypeLabels[notice.type])}
          </span>
          <ClockIcon />
          <span className="ml-1 whitespace-nowrap text-[0.625rem] leading-none">
            {notice.createdAt}
          </span>
        </span>
        <span className="line-clamp-2 text-[0.875rem] leading-normal text-white">
          {text(notice.title)}
        </span>
        <span className="mt-[0.2813rem] line-clamp-3 text-[0.6875rem] leading-normal text-[#c8cce2]">
          {text(notice.summary)}
        </span>
      </span>
    </Link>
  );
}
