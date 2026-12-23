import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';

function serialize(row: {
  id: number;
  index: number;
  locale: string;
  title: string;
  content: string;
  picture: string;
  display: boolean;
  created_at: Date;
  updated_at: Date;
}) {
  return {
    id: row.id,
    index: row.index,
    locale: row.locale,
    title: row.title,
    content: row.content,
    picture: row.picture,
    display: row.display,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/** GET /api/admin/notices — 全部公告（含未上架），按 index 升序 */
export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  const rows = await prisma.proclaim.findMany({ orderBy: [{ index: 'asc' }, { id: 'asc' }] });
  return NextResponse.json({ data: rows.map(serialize) });
}

/** POST /api/admin/notices — 新建公告 { locale, title, content, picture?, index?, display? } */
export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const body = await req.json();
    const locale = String(body.locale || '').trim();
    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    if (!locale || !title || !content) throw new Error('locale/title/content required');
    const maxIndex = await prisma.proclaim.aggregate({ _max: { index: true } });
    const row = await prisma.proclaim.create({
      data: {
        locale,
        title,
        content,
        picture: String(body.picture || ''),
        index: Number.isFinite(Number(body.index)) ? Number(body.index) : (maxIndex._max.index ?? 0) + 1,
        display: body.display !== false,
      },
    });
    return NextResponse.json({ success: true, data: serialize(row) });
  } catch (error) {
    return apiError(error, 400);
  }
}

/** PATCH /api/admin/notices — 更新 { id, ...fields } */
export async function PATCH(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const body = await req.json();
    const id = Number(body.id);
    if (!id) throw new Error('missing id');
    const data: Record<string, unknown> = {};
    for (const key of ['locale', 'title', 'content', 'picture'] as const) {
      if (body[key] !== undefined) data[key] = String(body[key]);
    }
    if (body.index !== undefined) data.index = Number(body.index);
    if (body.display !== undefined) data.display = Boolean(body.display);
    const row = await prisma.proclaim.update({ where: { id }, data });
    return NextResponse.json({ success: true, data: serialize(row) });
  } catch (error) {
    return apiError(error, 400);
  }
}

/** DELETE /api/admin/notices?id= */
export async function DELETE(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const id = Number(req.nextUrl.searchParams.get('id'));
    if (!id) throw new Error('missing id');
    await prisma.proclaim.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, 400);
  }
}
