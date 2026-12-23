import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

/** GET /api/notice/latest?locale=zh-HK — 当前语言最新一条上架公告（公开） */
export async function GET(req: NextRequest) {
  try {
    const locale = req.nextUrl.searchParams.get('locale') || '';
    if (!locale) return NextResponse.json({ data: null });
    const row = await prisma.proclaim.findFirst({
      where: { locale, display: true },
      orderBy: [{ index: 'asc' }, { id: 'asc' }],
    });
    return NextResponse.json(
      { data: row ? { id: row.id, title: row.title, content: row.content } : null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiError(error, 500);
  }
}
