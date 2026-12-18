import { NextRequest, NextResponse } from 'next/server';
import { createUserWithReferrer, createUserIfMissing, getUserByAddress, isEvmAddress, normalizeAddress } from '@/lib/user';
import { ensureUserBalance } from '@/lib/offchain-balance';
import { apiError } from '@/lib/api';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { normalizeReferralCodeInput } from '@/utils/login';
import { generateOperationHash } from '@/utils/operation';
import { USER_INIT } from '@/constants';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const address = normalizeAddress(String(body.walletAddress || body.address || ''));
    if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');

    const timestamp = Number(body.timestamp);
    const signature = String(body.signature || '');
    const referralCode = normalizeReferralCodeInput(body.referralCode);
    if (!timestamp || !signature) {
      return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });
    }

    assertTimestampFresh(timestamp);
    const message = await generateOperationHash({
      operationType: USER_INIT,
      amount: 0,
      walletAddress: address,
      description: referralCode,
      timestamp,
    });
    const valid = await verifySignature(address, signature, message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const existingUser = await getUserByAddress(address);
    if (!existingUser && !referralCode) throw new Error('REFERRAL_REQUIRED');

    const { user, created } = referralCode
      ? await createUserWithReferrer(address, referralCode)
      : await createUserIfMissing(address);
    await ensureUserBalance(user.address);
    return NextResponse.json({ exist: !created, data: user });
  } catch (error) {
    return apiError(error, 400);
  }
}
