import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { getUiText } from "@/utils/ui-text-server";

function BackArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-[1.125rem] w-[1.125rem]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

interface NoticePageShellProps {
  title: string;
  backHref: string;
  children: ReactNode;
}

export default async function NoticePageShell({
  title,
  backHref,
  children,
}: NoticePageShellProps) {
  const tt = await getUiText();
  return (
    <div
      className="mx-auto min-h-screen w-full max-w-[26.875rem] bg-[#080707] bg-cover bg-center bg-no-repeat bg-fixed text-white"
      style={{
        backgroundImage: "url('/static/ktb/1.webp')",
        fontFamily:
          'PingFang SC, -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif',
      }}
    >
      <div className="relative h-11 select-none text-center">
        <Link
          href={backHref}
          aria-label={tt('返回')}
          className="absolute left-0 top-0 z-10 flex h-11 w-12 items-center justify-center text-white"
        >
          <BackArrowIcon />
        </Link>
        <div className="mx-auto h-11 max-w-[60%] overflow-hidden text-ellipsis whitespace-nowrap text-[1.125rem] font-semibold leading-[2.75rem] text-white">
          {title}
        </div>
      </div>
      {children}
    </div>
  );
}
