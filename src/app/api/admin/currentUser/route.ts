import { NextRequest, NextResponse } from 'next/server';
import { validateBearerToken } from '@/utils/auth';

export async function GET(req: NextRequest) {
  const validationResponse = validateBearerToken(req);
  if (validationResponse) {
    return NextResponse.json({ data: { isLogin: false }, errorCode: '401', success: false }, { status: 401 });
  }
  return NextResponse.json({ success: true, data: { name: 'Admin', access: 'admin', userid: 'admin' } });
}
