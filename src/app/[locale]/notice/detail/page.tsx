import { getLocale } from "next-intl/server";
import NoticePageShell from "@/components/pages/notice/notice-page-shell";
import { getUiText } from "@/utils/ui-text-server";
import { getNoticeForLocale } from "@/lib/notice";

interface NoticeDetailPageProps {
  searchParams: Promise<{ id?: string | string[] }>;
}

export default async function NoticeDetailPage({
  searchParams,
}: NoticeDetailPageProps) {
  const tt = await getUiText();
  const locale = await getLocale();
  const params = await searchParams;
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const notice = await getNoticeForLocale(locale, Number(rawId));
  if (!notice) {
    return (
      <NoticePageShell title={tt('公告詳情')} backHref="/notice">
        <div className="p-[15px] text-[12px] text-[#c8d0df]">--</div>
      </NoticePageShell>
    );
  }
  const text = (value: string) => (notice.raw ? value : tt(value));

  return (
    <NoticePageShell title={tt('公告詳情')} backHref="/notice">
      <div className="p-[15px] text-[12px]">
        <h1 className="text-[16px] font-medium leading-[1.6] text-white">
          {text(notice.title)}
        </h1>
        <div className="mt-[15px] whitespace-pre-wrap text-[13px] leading-[1.8] text-[#c8d0df]">
          <p>{text(notice.content)}</p>
        </div>
        <div className="mb-5 mt-[18px] text-right text-[13px] leading-normal text-[#c8d0df]">
          {notice.createdAt}
        </div>
      </div>
    </NoticePageShell>
  );
}
