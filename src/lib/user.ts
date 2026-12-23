import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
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

async function createUserWithReferrerAddress(addressInput: string, referrerInput: string) {
  const address = normalizeAddress(addressInput);
  const referrerAddress = normalizeAddress(referrerInput);
  if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');
  if (!isEvmAddress(referrerAddress)) throw new Error('INVALID_REFERRER_ADDRESS');

  const existing = await prisma.user_info.findUnique({ where: { address } });
  if (existing) return { user: existing, created: false };

  const superior = await prisma.user_info.findUnique({
    where: { address: referrerAddress },
    select: { address: true, path: true },
  });
  if (!superior || !superior.path) throw new Error('INVALID_REFERRER_ADDRESS');
  if (superior.address.toLowerCase() === address) throw new Error('CANNOT_REFER_SELF');
  const directCount = await prisma.user_info.count({ where: { superior: superior.address.toLowerCase() } });
  if (directCount >= MAX_DIRECT_REFERRALS) throw new Error('DIRECT_REFERRAL_LIMIT');

  return await prisma.$transaction(async (tx) => {
    const user = await tx.user_info.create({
      data: {
        address,
        superior: superior.address.toLowerCase(),
      },
    });
    const withPath = await updateUserPath(user.id, superior.path, tx);
    return { user: withPath, created: true };
  });
}

export async function createRootUser(addressInput: string) {
  const address = normalizeAddress(addressInput);
  if (!isEvmAddress(address)) throw new Error('INVALID_ADDRESS');

  const existing = await prisma.user_info.findUnique({ where: { address } });
  if (existing) return { user: existing, created: false };

  return await prisma.$transaction(async (tx) => {
    const user = await tx.user_info.create({ data: { address } });
    const withPath = await updateUserPath(user.id, null, tx);
    return { user: withPath, created: true };
  });
}

export async function createUserWithReferrer(addressInput: string, referrerAddress: string) {
  return await createUserWithReferrerAddress(addressInput, referrerAddress);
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
