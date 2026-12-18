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
  1: "平台公告",
  2: "功能更新",
};

const genesisNoticeContent =
  "<p>各位社區夥伴：</p><p>創世節點計劃正式上線，全球限量 300 個創世節點名額，名額判定規則：前 300 個累計達標 5 萬 U 的地址，達標地址即可成為創世節點，享有交易賣稅手續費 3% 分紅權益，分紅相關詳情可在節點主頁面查閱。</p>";

export const notices: NoticeItem[] = [
  {
    id: 1,
    type: 1,
    title: "全球創世節點 已經開放",
    summary:
      "各位社區夥伴：創世節點計劃正式上線，全球限量 300 個創世節點名額，名額判定規則：前 300 個累計達標 5 萬 U 的地址，達標地址即可成為創世節點，享有交易賣稅手續費 3% 分紅權益，分紅相關詳情可在節點主頁面查閱。",
    content: genesisNoticeContent,
    createdAt: "2026-03-28 12:00:00",
    pic: "/static/ktb/2.webp",
  },
  {
    id: 2,
    type: 2,
    title: "創世節點計劃正式上線",
    summary:
      "創世節點計劃正式上線，全球限量 300 個創世節點名額，名額判定規則：前 300 個累計達標 5 萬 U 的地址，達標地址即可成為創世節點。",
    content: genesisNoticeContent,
    createdAt: "2026-03-27 18:30:00",
    pic: "/static/ktb/2.webp",
  },
  {
    id: 3,
    type: 1,
    title: "交易賣稅手續費 3% 分紅權益",
    summary:
      "前 300 個累計達標 5 萬 U 的地址，達標地址即可成為創世節點，享有交易賣稅手續費 3% 分紅權益，分紅相關詳情可在節點主頁面查閱。",
    content: genesisNoticeContent,
    createdAt: "2026-03-26 09:00:00",
    pic: "/static/ktb/2.webp",
  },
];
