export const DONATION_AMOUNT_OPTIONS = [
  { value: 1000, label: '₦1K' },
  { value: 2000, label: '₦2K' },
  { value: 5000, label: '₦5K' },
  { value: 10000, label: '₦10K' },
] as const;

export const MIN_DONATION_AMOUNT = 100;
export const MAX_DONATION_AMOUNT = 100000;

/** Largest preset ≤ amount needed, or exact remainder in custom when below the smallest chip. */
export function defaultDonationSelection(amountNeeded: number): {
  selected: number | null;
  custom: string;
} {
  if (amountNeeded < MIN_DONATION_AMOUNT) {
    return { selected: null, custom: '' };
  }

  const fittingPreset = DONATION_AMOUNT_OPTIONS.map((option) => option.value)
    .filter((value) => value <= amountNeeded)
    .sort((a, b) => b - a)[0];

  if (fittingPreset != null) {
    return { selected: fittingPreset, custom: '' };
  }

  return { selected: null, custom: String(amountNeeded) };
}
