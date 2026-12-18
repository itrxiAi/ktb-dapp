export function normalizeReferralCodeInput(referralCode?: string | null) {
  const normalized = (referralCode || '').trim();
  if (!normalized) return '';
  if (normalized.length > 64 || /\s/.test(normalized)) throw new Error('INVALID_REFERRAL_CODE');
  return normalized;
}
