import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { randomReferralCode } from '@/utils/auth';
import { MAX_DIRECT_REFERRALS } from '@/constants';

if (typeof window !== 'undefined') {
  throw new Error('src/lib/user.ts is server-only');
}

export function normalizeAddress(address: string) {
  return address.trim().toLowerCase();
}

export function isEvmAddress(address: string) {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

export async function updateUserPath(userId: number, superiorPath: string | null, tx: Prisma.TransactionClient) {
  const own = String(userId);
  const path = superiorPath ? `${superiorPath}.${own}` : own;
  const depth = path.split('.').length - 1;
  return await tx.user_info.update({
    where: { id: userId },
    data: { path, depth },
  });
}

async function createUserWithReferralCode(addressInput: string, referralCode?: string | null) {
  const address = normalizeAddress(addressInput);
  if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');

  const existing = await prisma.user_info.findUnique({ where: { address } });
  if (existing) return { user: existing, created: false };

  let superior: { address: string; path: string | null } | null = null;
  if (referralCode) {
    superior = await prisma.user_info.findUnique({
      where: { referral_code: referralCode },
      select: { address: true, path: true },
    });
    if (!superior || !superior.path) throw new Error('INVALID_REFERRAL_CODE');
    if (superior.address.toLowerCase() === address) throw new Error('CANNOT_REFER_SELF');
    const directCount = await prisma.user_info.count({ where: { superior: superior.address.toLowerCase() } });
    if (directCount >= MAX_DIRECT_REFERRALS) throw new Error('DIRECT_REFERRAL_LIMIT');
  }

  return await prisma.$transaction(async (tx) => {
    const user = await tx.user_info.create({
      data: {
        address,
        superior: superior?.address.toLowerCase() || null,
        referral_code: randomReferralCode(address),
      },
    });
    const withPath = await updateUserPath(user.id, superior?.path || null, tx);
    return { user: withPath, created: true };
  });
}

export async function createUserIfMissing(addressInput: string) {
  return await createUserWithReferralCode(addressInput, null);
}

export async function createUserWithReferrer(addressInput: string, referralCode: string) {
  return await createUserWithReferralCode(addressInput, referralCode);
}

export async function bindReferrer(addressInput: string, referralCode: string) {
  const address = normalizeAddress(addressInput);
  const user = await prisma.user_info.findUnique({ where: { address } });
  if (!user) throw new Error('USER_NOT_FOUND');
  if (user.superior) throw new Error('REFERRER_ALREADY_BOUND');

  const superior = await prisma.user_info.findUnique({ where: { referral_code: referralCode } });
  if (!superior || !superior.path) throw new Error('INVALID_REFERRAL_CODE');
  if (superior.address.toLowerCase() === address) throw new Error('CANNOT_REFER_SELF');

  const descendants = await prisma.user_info.count({
    where: { path: { startsWith: `${user.path || user.id}.` } },
  });
  if (descendants > 0) throw new Error('USER_HAS_SUBORDINATES');

  const directCount = await prisma.user_info.count({ where: { superior: superior.address.toLowerCase() } });
  if (directCount >= MAX_DIRECT_REFERRALS) throw new Error('DIRECT_REFERRAL_LIMIT');

  return await prisma.$transaction(async (tx) => {
    await tx.user_info.update({
      where: { id: user.id },
      data: { superior: superior.address.toLowerCase() },
    });
    return await updateUserPath(user.id, superior.path, tx);
  });
}

export async function getUserByAddress(addressInput: string) {
  return await prisma.user_info.findUnique({ where: { address: normalizeAddress(addressInput) } });
}

export async function getDirectSubordinates(addressInput: string) {
  const address = normalizeAddress(addressInput);
  return await prisma.user_info.findMany({
    where: { superior: address },
    orderBy: { created_at: 'asc' },
  });
}
