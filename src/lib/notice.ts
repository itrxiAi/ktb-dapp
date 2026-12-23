import prisma from '@/lib/prisma';
import { notices as fallbackNotices, type NoticeItem } from '@/components/pages/notice/notice-data';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/notice.ts is server-only');
}

export interface ResolvedNoticeItem extends NoticeItem {
  /** true = 后台公告（proclaim 表，内容已是目标语言，不再走 ui-text 翻译） */
  raw?: boolean;
}

function formatDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

/**
 * 公告读取：proclaim 表有该语言的上架公告时用后台数据，否则回退到前端写死的参考站文案。
 */
export async function getNoticesForLocale(locale: string): Promise<ResolvedNoticeItem[]> {
  try {
    const rows = await prisma.proclaim.findMany({
      where: { locale, display: true },
      orderBy: [{ index: 'asc' }, { id: 'asc' }],
    });
    if (!rows.length) return fallbackNotices;
    return rows.map((row) => ({
      id: row.id,
      type: 1,
      title: row.title,
      summary: row.content.replace(/\s+/g, ' ').slice(0, 80),
      content: row.content,
      createdAt: formatDateTime(row.created_at),
      pic: row.picture || '/static/ktb/2.webp',
      raw: true,
    }));
  } catch {
    return fallbackNotices;
  }
}

export async function getNoticeForLocale(locale: string, id: number): Promise<ResolvedNoticeItem | undefined> {
  const list = await getNoticesForLocale(locale);
  return list.find((item) => item.id === id) ?? list[0];
}
