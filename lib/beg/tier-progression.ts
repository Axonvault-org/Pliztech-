import type { MeUser } from '@/lib/api/types';

/**
 * Mirrors backend `BegService.checkTierProgression` error messages
 * (pliz-backend/src/modules/Beg/services/beg.service.ts).
 */
export function getBegAmountTierError(
  requestedAmount: number,
  user: MeUser | null
): string | null {
  if (!Number.isFinite(requestedAmount)) return null;

  if (requestedAmount > 200_000) {
    return 'The maximum request amount is ₦200,000 during our current phase.';
  }

  if (requestedAmount <= 10_000) {
    return null;
  }

  const isVerified = Boolean(user?.verification?.isVerified);
  const totalDonated = Number(user?.stats?.totalDonated) || 0;
  const hasDonated = totalDonated > 0;

  if (requestedAmount > 10_000) {
    if (!isVerified && !hasDonated) {
      return 'To request more than ₦10,000 you need to verify your identity and make at least 1 donation.';
    }
    if (!isVerified) {
      return 'To request more than ₦10,000 you must complete your identity verification.';
    }
    if (!hasDonated) {
      return 'To request more than ₦10,000 you must make at least 1 donation first.';
    }
  }

  if (requestedAmount > 50_000) {
    if (totalDonated < 10_000) {
      const donated = totalDonated.toLocaleString();
      return `To request more than ₦50,000 you must have donated at least ₦10,000 in total. You have donated ₦${donated} so far.`;
    }
  }

  if (requestedAmount > 100_000) {
    if (totalDonated < 50_000) {
      const donated = totalDonated.toLocaleString();
      return `To request more than ₦100,000 you must have donated at least ₦50,000 in total. You have donated ₦${donated} so far.`;
    }
  }

  return null;
}

export type TrustLimitSnapshot = {
  tierName: string;
  maxAmount: number;
  progressPercentage: number;
  message: string;
};

function formatWholeNaira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString('en-NG')}`;
}

/**
 * Same tier rules as backend `TrustScoreService.getUserTier` and beg amount checks.
 * Built from this user's verification flag and donation total, so the trust card
 * does not reuse another tier's label or a stale cached limit.
 */
export function describeTrustLimit(input: {
  isVerified: boolean;
  totalDonated: number;
}): TrustLimitSnapshot {
  const totalDonated = Math.max(0, Number(input.totalDonated) || 0);
  const isVerified = Boolean(input.isVerified);
  const hasDonated = totalDonated > 0;

  if (isVerified && totalDonated >= 50_000) {
    return {
      tierName: 'Super User',
      maxAmount: 200_000,
      progressPercentage: 100,
      message: 'You are at the highest tier: 5 approved requests per day.',
    };
  }

  if (isVerified && totalDonated >= 10_000) {
    const needed = 50_000;
    const remaining = Math.max(0, needed - totalDonated);
    return {
      tierName: 'Trusted User',
      maxAmount: 100_000,
      progressPercentage: Math.min(100, Math.round((totalDonated / needed) * 100)),
      message: `Next: Donate ${formatWholeNaira(remaining)} more (${formatWholeNaira(totalDonated)} of ${formatWholeNaira(needed)} donated)`,
    };
  }

  if (isVerified && hasDonated) {
    const needed = 10_000;
    const remaining = Math.max(0, needed - totalDonated);
    return {
      tierName: 'Verified User',
      maxAmount: 50_000,
      progressPercentage: Math.min(100, Math.round((totalDonated / needed) * 100)),
      message: `Next: Donate ${formatWholeNaira(remaining)} more (${formatWholeNaira(totalDonated)} of ${formatWholeNaira(needed)} donated)`,
    };
  }

  const steps: string[] = [];
  if (!isVerified) steps.push('Complete KYC identity verification');
  if (!hasDonated) steps.push('Make at least 1 donation of any amount');
  const completed = [isVerified, hasDonated].filter(Boolean).length;

  return {
    tierName: 'Newcomer',
    maxAmount: 10_000,
    progressPercentage: Math.round((completed / 2) * 100),
    message: steps.length > 0 ? `Next: ${steps.join(' • ')}` : 'Build trust by verifying your identity and helping others.',
  };
}

export function parseAmountInput(value: string): number | null {
  const cleaned = value.replace(/,/g, '').trim();
  if (!cleaned || !/^\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}
