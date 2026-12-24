import { getLocale } from "next-intl/server";
import NoticeCard from "@/components/pages/notice/notice-card";
import { getUiText } from "@/utils/ui-text-server";
import { getNoticesForLocale } from "@/lib/notice";
import NoticePageShell from "@/components/pages/notice/notice-page-shell";

export default async function NoticePage() {
  const tt = await getUiText();
  const locale = await getLocale();
  const notices = await getNoticesForLocale(locale);
  return (
    <NoticePageShell title={tt('公告')} backHref="/">
      <div className="px-[0.9375rem] pb-[0.9375rem] pt-[0.7188rem]">
        <div className="mb-[0.9375rem] mt-[0.3125rem] text-center text-[0.75rem] leading-normal text-[#e3e7f1]">
          {tt('最新平台動態與行業資訊')}
        </div>

        {notices.map((notice) => (
          <NoticeCard key={`${notice.raw ? 'db' : 'static'}-${notice.id}`} notice={notice} />
        ))}

        <div className="flex flex-col items-center py-[0.9375rem]">
          <div className="text-[0.75rem] leading-normal text-[#c8d0df]">
            {tt('暫無更多公告')}
          </div>
        </div>
      </div>
    </NoticePageShell>
  );
}
