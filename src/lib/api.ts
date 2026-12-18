import { NextResponse } from 'next/server';
import { ErrorCode } from '@/lib/errors';

export function apiError(error: unknown, status = 500) {
  const message = error instanceof Error ? error.message : String(error || ErrorCode.SERVER_ERROR);
  return NextResponse.json({ error: message }, { status });
}

export function normalizeAddressParam(address?: string | null) {
  if (!address) throw new Error(ErrorCode.MISSING_WALLET_ADDRESS);
  return address.toLowerCase();
}
