import { NextResponse } from 'next/server';
import { getJsonConfig } from '@/lib/config';
import { apiError } from '@/lib/api';

export interface SlideOverride {
  image?: string;
  tag?: string;
  title?: string;
  subtitle?: string;
  link?: string;
}

/** GET /api/banners — 首页轮播的后台覆盖配置（无需鉴权，内容为公开运营文案） */
export async function GET() {
  try {
    const overrides = await getJsonConfig<Record<string, SlideOverride>>('home.slideOverrides', {});
    return NextResponse.json({ data: overrides }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return apiError(error, 500);
  }
}
