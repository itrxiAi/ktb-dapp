import prisma from '@/lib/prisma';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/notice.ts is server-only');
}

export type NoticeType = 1 | 2;

export interface NoticeItem {
  id: number;
  type: NoticeType;
  title: string;
  summary: string;
  content: string;
  createdAt: string;
  pic: string;
}

export const noticeTypeLabels: Record<NoticeType, string> = {
  1: '平台公告',
  2: '功能更新',
};

function formatDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

/** 公告读取：只读 proclaim 表（按语言 + 已上架），无数据返回空数组 */
export async function getNoticesForLocale(locale: string): Promise<NoticeItem[]> {
  try {
    const rows = await prisma.proclaim.findMany({
      where: { locale, display: true },
      orderBy: [{ index: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      type: 1,
      title: row.title,
      summary: row.content.replace(/\s+/g, ' ').slice(0, 80),
      content: row.content,
      createdAt: formatDateTime(row.created_at),
      pic: row.picture || '/static/ktb/2.webp',
    }));
  } catch {
    return [];
  }
}

export async function getNoticeForLocale(locale: string, id: number): Promise<NoticeItem | undefined> {
  const list = await getNoticesForLocale(locale);
  return list.find((item) => item.id === id) ?? list[0];
}
