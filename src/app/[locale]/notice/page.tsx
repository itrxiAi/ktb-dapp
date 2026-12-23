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
      <div className="px-[15px] pb-[15px] pt-[11.5px]">
        <div className="mb-[15px] mt-[5px] text-center text-[12px] leading-normal text-[#e3e7f1]">
          {tt('最新平台動態與行業資訊')}
        </div>

        {notices.map((notice) => (
          <NoticeCard key={`${notice.raw ? 'db' : 'static'}-${notice.id}`} notice={notice} />
        ))}

        <div className="flex flex-col items-center py-[15px]">
          <div className="text-[12px] leading-normal text-[#c8d0df]">
            {tt('暫無更多公告')}
          </div>
        </div>
      </div>
    </NoticePageShell>
  );
}
