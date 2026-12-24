import { NextRequest, NextResponse } from 'next/server';
import { createRootUser, createUserWithReferrer, getUserByAddress, isEvmAddress, normalizeAddress } from '@/lib/user';
import { ensureUserBalance } from '@/lib/offchain-balance';
import { apiError } from '@/lib/api';
import { getRootUserAddress } from '@/lib/config';
import { assertTimestampFresh, verifySignature } from '@/utils/auth';
import { normalizeReferrerAddressInput } from '@/utils/login';
import { generateOperationHash } from '@/utils/operation';
import { USER_INIT } from '@/constants';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const address = normalizeAddress(String(body.walletAddress || body.address || ''));
    if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');

    const timestamp = Number(body.timestamp);
    const signature = String(body.signature || '');
    const referrer = normalizeReferrerAddressInput(body.referrer || body.referrerAddress);
    if (!timestamp || !signature) {
      return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });
    }

    assertTimestampFresh(timestamp);
    const message = await generateOperationHash({
      operationType: USER_INIT,
      amount: 0,
      walletAddress: address,
      description: referrer,
      timestamp,
    });
    const valid = await verifySignature(address, signature, message);
    if (!valid) return NextResponse.json({ error: 'INVALID_SIGNATURE' }, { status: 401 });

    const existingUser = await getUserByAddress(address);
    const rootAddress = normalizeAddress(await getRootUserAddress());
    const isConfiguredRoot = Boolean(rootAddress && rootAddress === address);
    if (!existingUser && !referrer && !isConfiguredRoot) throw new Error('REFERRAL_REQUIRED');

    const { user, created } = existingUser
      ? { user: existingUser, created: false }
      : referrer
        ? await createUserWithReferrer(address, referrer)
        : await createRootUser(address);
    await ensureUserBalance(user.address);
    return NextResponse.json({ exist: !created, data: user });
  } catch (error) {
    return apiError(error, 400);
  }
}
