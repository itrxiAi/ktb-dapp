import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const { username, password, type } = await req.json();
  const expectedUser = process.env.ADMIN_USERNAME || 'admin';
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedPassword || !process.env.AUTH_BEARER) {
    return NextResponse.json({ status: 'error', message: 'admin auth is not configured' }, { status: 503 });
  }
  if (username !== expectedUser || password !== expectedPassword) {
    return NextResponse.json({ status: 'error', type, currentAuthority: 'guest', message: 'invalid username or password' }, { status: 401 });
  }
  return NextResponse.json({ status: 'ok', type, currentAuthority: 'admin', token: process.env.AUTH_BEARER });
}
