export const REFERRER_STORAGE_KEY = 'ktb_referrer';

export function normalizeReferrerAddressInput(referrer?: string | null) {
  const normalized = (referrer || '').trim().toLowerCase();
  if (!normalized) return '';
  if (!/^0x[a-f0-9]{40}$/.test(normalized)) throw new Error('INVALID_REFERRER_ADDRESS');
  return normalized;
}
