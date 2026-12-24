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
        <div className="p-[0.9375rem] text-[0.75rem] text-[#c8d0df]">--</div>
      </NoticePageShell>
    );
  }
  const text = (value: string) => (notice.raw ? value : tt(value));

  return (
    <NoticePageShell title={tt('公告詳情')} backHref="/notice">
      <div className="p-[0.9375rem] text-[0.75rem]">
        <h1 className="text-[1rem] font-medium leading-[1.6] text-white">
          {text(notice.title)}
        </h1>
        <div className="mt-[0.9375rem] whitespace-pre-wrap text-[0.8125rem] leading-[1.8] text-[#c8d0df]">
          <p>{text(notice.content)}</p>
        </div>
        <div className="mb-5 mt-[1.125rem] text-right text-[0.8125rem] leading-normal text-[#c8d0df]">
          {notice.createdAt}
        </div>
      </div>
    </NoticePageShell>
  );
}
