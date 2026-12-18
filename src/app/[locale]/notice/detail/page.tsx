import { notices } from "@/components/pages/notice/notice-data";
import NoticePageShell from "@/components/pages/notice/notice-page-shell";

interface NoticeDetailPageProps {
  searchParams: Promise<{ id?: string | string[] }>;
}

export default async function NoticeDetailPage({
  searchParams,
}: NoticeDetailPageProps) {
  const params = await searchParams;
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const notice =
    notices.find((item) => item.id === Number(rawId)) ?? notices[0];

  return (
    <NoticePageShell title="公告詳情" backHref="/notice">
      <div className="p-[15px] text-[12px]">
        <h1 className="text-[16px] font-medium leading-[1.6] text-white">
          {notice.title}
        </h1>
        <div
          className="mt-[15px] text-[13px] leading-[1.8] text-[#c8d0df] [&_p]:mb-[13px] [&_p:last-child]:mb-0"
          dangerouslySetInnerHTML={{ __html: notice.content }}
        />
        <div className="mb-5 mt-[18px] text-right text-[13px] leading-normal text-[#c8d0df]">
          {notice.createdAt}
        </div>
      </div>
    </NoticePageShell>
  );
}
