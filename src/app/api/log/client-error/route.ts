import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    if (body.length < 4096) {
      console.error('[client-error]', body);
    }
  } catch {
    // 采集接口永不报错
  }
  return NextResponse.json({ ok: true });
}
