import Ionicons from '@expo/vector-icons/Ionicons';

export type ActivityRequestStatus =
  | 'funded'
  | 'active'
  | 'pending'
  | 'expired'
  | 'withdrawn'
  | 'cancelled'
  | 'rejected'
  | 'flagged';

/** UI row for Activity → Requests (API-mapped). */
export type ActivityRequest = {
  id: string;
  title: string;
  timeAgo: string;
  /** From API `expiresAt` — e.g. "2h left", "Expired". */
  expiresLabel?: string;
  status: ActivityRequestStatus;
  /** Raw request status from the API, used by manage actions. */
  begStatus: string;
  approved: boolean;
  isWithdrawn: boolean;
  expiresAt: string;
  /** Goal the requester asked for. */
  amount: number;
  /** Amount already given toward that goal. */
  amountRaised: number;
  categoryId: string;
  categoryLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
};

/** UI row for Activity → Giving (API-mapped). */
export type GivingContribution = {
  id: string;
  requestId: string;
  recipientName: string;
  recipientInitial: string;
  recipientColor: string;
  description: string;
  amount: number;
  timeAgo: string;
  categoryId: string;
  icon: keyof typeof Ionicons.glyphMap;
};
