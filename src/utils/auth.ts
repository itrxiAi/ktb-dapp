import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verifyMessage } from 'viem';
import prisma from '@/lib/prisma';
import { MAX_TIMESTAMP_GAP_MS } from '@/constants';
import { ExpiringMap } from '@/utils/expiringMap';

if (typeof window !== 'undefined') {
  throw new Error('src/utils/auth.ts is server-only');
}

export const operationControl = new ExpiringMap<string, boolean>(MAX_TIMESTAMP_GAP_MS);

export async function verifySignature(
  walletAddress: string,
  signatureString: string,
  message: string
): Promise<boolean> {
  try {
    return await verifyMessage({
      address: walletAddress as `0x${string}`,
      message,
      signature: signatureString as `0x${string}`,
    });
  } catch (error) {
    console.error('EVM signature verification error:', error);
    return false;
  }
}

export function assertTimestampFresh(timestamp: number) {
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > MAX_TIMESTAMP_GAP_MS) {
    throw new Error('EXPIRED_TIMESTAMP');
  }
}

export async function isInBlacklist(address: string) {
  const user = await prisma.user_info.findUnique({
    where: { address: address.toLowerCase() },
    select: { blacklist: true },
  });
  return user?.blacklist === true;
}

export async function setBanStatus(address: string, ban: boolean): Promise<boolean> {
  try {
    await prisma.user_info.update({
      where: { address: address.toLowerCase() },
      data: { blacklist: ban ? true : null },
    });
    return true;
  } catch {
    return false;
  }
}

export function validateBearerToken(req: NextRequest): NextResponse | null {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Authorization header is required' }, { status: 401 });
  }
  const token = authHeader.split(' ')[1];
  if (!process.env.AUTH_BEARER || token !== process.env.AUTH_BEARER) {
    return NextResponse.json({ error: 'Invalid authentication token' }, { status: 401 });
  }
  return null;
}

export function randomReferralCode(address: string): string {
  const hash = crypto.createHash('sha256').update(address.toLowerCase()).digest();
  return hash.subarray(0, 6).toString('base64url').toUpperCase();
}
