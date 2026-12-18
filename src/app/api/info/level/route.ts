import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { apiError } from '@/lib/api';

export async function GET() {
  try {
    const rows = await prisma.user_info.groupBy({ by: ['team_level'], _count: true, orderBy: { team_level: 'asc' } });
    return NextResponse.json({ data: rows.map((row) => ({ level: row.team_level, count: row._count })) });
  } catch (error) {
    return apiError(error, 500);
  }
}
