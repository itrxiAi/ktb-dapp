import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { clearConfigCache, setConfigValue } from '@/lib/config';
import { validateBearerToken } from '@/utils/auth';
import { apiError } from '@/lib/api';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  const rows = await prisma.config.findMany({ orderBy: { key: 'asc' } });
  return NextResponse.json({ data: rows });
}

export async function POST(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  try {
    const { key, value } = await req.json();
    if (!key) return NextResponse.json({ error: 'missing key' }, { status: 400 });
    await setConfigValue(String(key), String(value ?? ''));
    return NextResponse.json({ success: true });
  } catch (error) {
    return apiError(error, 400);
  }
}

export async function DELETE(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) return validationResponse;
  clearConfigCache();
  return NextResponse.json({ success: true });
}
