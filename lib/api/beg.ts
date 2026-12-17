import { apiUrl } from '@/constants/api';
import { REQUEST_CATEGORIES } from '@/constants/categories';
import {
  begAcceptsDonations,
  isBegPastOrClosedForDonorNav,
  mapBegStatusToActivityStatus,
} from '@/lib/beg/beg-status';
import { clampBegDescription } from '@/lib/beg/description-limits';
import { avatarColorFromSeed } from '@/lib/user/avatar-color';
import type { ActivityRequest } from '@/lib/types/activity';
import type { BrowseRequest, TrendingRequest } from '@/lib/types/home';
import type { RequestDetail } from '@/lib/types/requests';
import { isWebAuthEnvironment } from '@/lib/auth/web-auth';

import Ionicons from '@expo/vector-icons/Ionicons';

import { apiFailureFromResponseJson, PlizApiError } from './types';

export const VERIFIED_BY_PLZ_BADGE = 'Verified Request';

/** Re-exported for callers that import donation helpers from the beg API module. */
export { isBegPastOrClosedForDonorNav } from '@/lib/beg/beg-status';

export function verifiedBadgeForBeg(approved: boolean | undefined): string | undefined {
  return approved === true ? VERIFIED_BY_PLZ_BADGE : undefined;
}

/** Category enum expected by POST /api/begs (express-validator). */
export type BegApiCategory =
  | 'food'
  | 'transport'
  | 'rent'
  | 'medical'
  | 'education'
  | 'emergency'
  | 'other';

export type BegExpiryHours = 24 | 72 | 168;

export type CreateBegBody = {
  title: string;
  description: string;
  category: BegApiCategory;
  amountRequested: number;
  /** 24, 72, or 168 (7 days) — sent when backend controller forwards to BegService */
  expiryHours?: BegExpiryHours;
  isAnonymous?: boolean;
  mediaType?: 'video' | 'audio' | 'text';
  mediaUrl?: string;
};

export type CreatedBeg = {
  id: string;
  title?: string | null;
  description: string | null;
  categoryId: string;
  amountRequested: number;
  amountRaised: number;
  status: string;
  approved: boolean;
  isAnonymous: boolean;
  mediaType: string | null;
  mediaUrl: string | null;
  expiresAt: string;
  createdAt: string;
};

export type TrustProgress = {
  currentScore: number;
  currentTier: number;
  currentTierName: string;
  currentTierBadge: string;
  nextTier: number | null;
  nextTierName: string | null;
  nextTierBadge: string | null;
  pointsToNextTier: number | null;
  progressPercentage: number;
  capabilities: {
    maxAmount: number;
    requestsPerDay: number;
    cooldownHours: number;
    cooldownDays: number;
  };
  nextCapabilities: {
    maxAmount: number;
    requestsPerDay: number;
    cooldownHours: number;
    cooldownDays: number;
  } | null;
  breakdown: {
    isVerified: boolean;
    hasDonated: boolean;
    totalDonated: number;
    phoneVerified: boolean;
    documentVerified: boolean;
    abuseFlags: number;
  };
  nextTierRequirements: string[];
  recommendations: string[];
  isMaxTier: boolean;
};

/** Map Ask-for-help UI category ids to API category names (DB slug names). */
const UI_CATEGORY_TO_API: Record<string, BegApiCategory> = {
  food: 'food',
  health: 'medical',
  rent: 'rent',
  family: 'emergency',
  education: 'education',
  transport: 'transport',
  work: 'other',
  help: 'other',
};

export function uiCategoryToApiCategory(uiCategoryId: string): BegApiCategory {
  return UI_CATEGORY_TO_API[uiCategoryId] ?? 'other';
}

/** Backend: 10–60 words, 300 characters (BegService). */
export function clampBegDescriptionForApi(description: string): string {
  return clampBegDescription(description);
}

/**
 * POST /api/begs — create a beg (Bearer required, profile must be complete).
 */
export async function createBeg(
  accessToken: string,
  body: CreateBegBody
): Promise<{ beg: CreatedBeg; message: string }> {
  const res = await fetch(apiUrl('/api/begs'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      title: body.title,
      description: body.description,
      category: body.category,
      amountRequested: body.amountRequested,
      ...(body.expiryHours != null ? { expiryHours: body.expiryHours } : {}),
      isAnonymous: body.isAnonymous ?? false,
      mediaType: body.mediaType ?? 'text',
      ...(body.mediaUrl ? { mediaUrl: body.mediaUrl } : {}),
    }),
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    errors?: { field: string; message: string }[];
    data?: { beg: CreatedBeg };
  };

  if (!res.ok || data.success !== true) {
    throw new PlizApiError(
      data.message ?? `Request failed (${res.status})`,
      res.status,
      Array.isArray(data.errors) ? data.errors : []
    );
  }

  if (!data.data?.beg) {
    throw new PlizApiError('Unexpected response shape', res.status);
  }

  return { beg: data.data.beg, message: data.message ?? 'Beg created' };
}

export type UpdateBegBody = {
  title?: string;
  description?: string;
  category?: BegApiCategory;
  amountRequested?: number;
  expiryHours?: BegExpiryHours;
  isAnonymous?: boolean;
  mediaType?: 'video' | 'audio' | 'text';
};

/** PUT /api/begs/:id — owner edit while the request is still pending approval. */
export async function updateBeg(
  accessToken: string,
  begId: string,
  body: UpdateBegBody
): Promise<{ beg: BegFeedItem; message: string }> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}`), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    errors?: { field: string; message: string }[];
    data?: { beg: BegFeedItem };
  };

  if (!res.ok || data.success !== true || !data.data?.beg) {
    throw new PlizApiError(
      data.message ?? `Request failed (${res.status})`,
      res.status,
      Array.isArray(data.errors) ? data.errors : []
    );
  }

  return { beg: normalizeBegFeedItem(data.data.beg), message: data.message ?? 'Request updated' };
}

async function postBegAction(
  accessToken: string,
  path: string
): Promise<string> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as { success?: boolean; message?: string };
  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }
  return data.message ?? 'Done';
}

/** POST /api/begs/:id/cancel — owner cancel before the request is completed. */
export function cancelOwnBeg(accessToken: string, begId: string): Promise<string> {
  return postBegAction(accessToken, `/api/begs/${encodeURIComponent(begId)}/cancel`);
}

export type FulfillReason = 'outside_help' | 'another_way' | 'partial' | 'other';

/** POST /api/begs/:id/fulfill — stop donations and keep the raised amount for withdrawal. */
export async function fulfillOwnBeg(
  accessToken: string,
  begId: string,
  reason: FulfillReason,
  note?: string
): Promise<{ amountRaised: number }> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/fulfill`), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ reason, note: note?.trim() || undefined }),
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: { amountRaised?: number };
  };
  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }
  return { amountRaised: Math.round(Number(data.data?.amountRaised) || 0) };
}

/** POST /api/begs/:id/delete — owner soft-delete. Funded donations are marked for refund. */
export function deleteOwnBeg(accessToken: string, begId: string): Promise<string> {
  return postBegAction(accessToken, `/api/begs/${encodeURIComponent(begId)}/delete`);
}

/** POST /api/begs/:id/reshare — owner allows or blocks other people from sharing. */
export async function setOwnBegReshare(
  accessToken: string,
  begId: string,
  enabled: boolean
): Promise<boolean> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/reshare`), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ enabled }),
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as { success?: boolean; message?: string; data?: { allowReshare?: boolean } };
  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }
  return data.data?.allowReshare ?? enabled;
}

/** POST /api/begs/:id/view — count one open of a shared link. */
export async function recordSharedRequestView(
  begId: string,
  attribution?: { visitorId?: string; referrerHost?: string }
): Promise<{ viewCount: number; impressionCount: number }> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/view`), {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      visitorId: attribution?.visitorId,
      referrerHost: attribution?.referrerHost,
    }),
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: { viewCount?: number; impressionCount?: number };
  };
  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }
  return {
    viewCount: Number(data.data?.viewCount) || 0,
    impressionCount: Number(data.data?.impressionCount) || 0,
  };
}

export type BegUpdateItem = {
  id: string;
  begId: string;
  userId: string;
  body: string;
  createdAt: string;
  /** True when moderation is holding the update before it is published. */
  held?: boolean;
};

export async function getBegUpdates(begId: string, accessToken?: string | null): Promise<BegUpdateItem[]> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (accessToken?.trim()) headers.Authorization = `Bearer ${accessToken.trim()}`;
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/updates`), {
    method: 'GET',
    headers,
  });
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }
  const data = json as { success?: boolean; message?: string; data?: { updates?: BegUpdateItem[] } };
  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }
  return data.data?.updates ?? [];
}

export async function postBegUpdate(
  accessToken: string,
  begId: string,
  body: string
): Promise<BegUpdateItem> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/updates`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ body }),
  });
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }
  const data = json as {
    success?: boolean;
    message?: string;
    data?: { update?: BegUpdateItem };
  };
  if (!res.ok || data.success !== true || !data.data?.update) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }
  return data.data.update;
}

/** GET /api/begs/trust/progress — current tier, limits, and next unlocks. */
export async function getTrustProgress(accessToken: string): Promise<TrustProgress> {
  const res = await fetch(apiUrl('/api/begs/trust/progress'), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: { progress?: TrustProgress };
  };

  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }

  if (!data.data?.progress) {
    throw new PlizApiError('Unexpected response shape', res.status);
  }

  return data.data.progress;
}

/** GET /api/begs/expiring — owner’s begs ending within ~1 hour. */
export type ExpiringBegApi = {
  id: string;
  description: string | null;
  expiryHours: number;
  expiresAt: string;
  amountRequested: number;
  amountRaised: number;
};

/**
 * GET /api/begs/expiring
 */
export async function getExpiringBegs(accessToken: string): Promise<ExpiringBegApi[]> {
  const res = await fetch(apiUrl('/api/begs/expiring'), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: { begs?: ExpiringBegApi[] };
  };

  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }

  return data.data?.begs ?? [];
}

/** Single item from GET /api/begs feed (matches backend IBegResponse JSON). */
export type BegFeedItem = {
  id: string;
  userId: string;
  username?: string;
  displayName?: string;
  isAnonymous?: boolean;
  firstName?: string;
  lastName?: string;
  ownerAvatarUrl?: string;
  /** Legacy/alternate API key */
  owner_avatar_url?: string;
  /** Owner completed KYC; shown even when the request is anonymous. */
  ownerKycVerified?: boolean;
  /** Stored headline. Older requests omit this and fall back to the description. */
  title?: string | null;
  expiryHours?: number;
  description: string | null;
  category?: {
    id: string;
    name: string;
    slug: string;
    icon: string | null;
  } | null;
  amountRequested: number;
  amountRaised: number;
  percentFunded?: number;
  evidenceCount?: number;
  reactionCount?: number;
  commentCount?: number;
  status: string;
  approved: boolean;
  approvedAt?: string | null;
  /** When false, only the requester can share this request. */
  allowReshare?: boolean;
  viewCount?: number;
  impressionCount?: number;
  isWithdrawn?: boolean;
  withdrawnAt?: string | null;
  expiresAt: string;
  createdAt: string;
  /** Last time the owner saved an edit. Absent until they change the request. */
  ownerEditedAt?: string | null;
  timeRemaining?: string;
  viewerDonation?: {
    totalAmount: number;
    donationCount: number;
    lastDonatedAt: string;
  } | null;
};

export type GetBegsFeedResult = {
  begs: BegFeedItem[];
  pagination: { page: number; limit: number; total: number; pages: number };
};

function begCategorySlug(beg: BegFeedItem): string {
  return beg.category?.slug || 'other';
}

function begCategoryLabel(beg: BegFeedItem): string {
  return beg.category?.name?.trim() || 'Help';
}

/** Map API category slug to Ask-for-help UI category id (for icons / filters). */
export function apiCategorySlugToUiCategoryId(slug: string): string {
  const map: Record<string, string> = {
    food: 'food',
    transport: 'transport',
    rent: 'rent',
    medical: 'health',
    education: 'education',
    emergency: 'family',
    other: 'help',
  };
  return map[slug] ?? 'help';
}

/**
 * GET /api/begs — public active feed (optional category filter).
 */
export async function getBegsFeed(options?: {
  page?: number;
  limit?: number;
  category?: BegApiCategory;
  accessToken?: string | null;
}): Promise<GetBegsFeedResult> {
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 50;
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(limit));
  if (options?.category) {
    params.set('category', options.category);
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options?.accessToken?.trim()) {
    headers.Authorization = `Bearer ${options.accessToken.trim()}`;
  }

  const res = await fetch(`${apiUrl('/api/begs')}?${params.toString()}`, {
    method: 'GET',
    headers,
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: {
      begs: BegFeedItem[];
      pagination?: { page: number; limit: number; total: number; pages: number };
    };
  };

  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }

  const begs = (data.data?.begs ?? []).map(normalizeBegFeedItem);
  const p = data.data?.pagination;
  return {
    begs,
    pagination: {
      page: p?.page ?? page,
      limit: p?.limit ?? limit,
      total: p?.total ?? begs.length,
      pages: p?.pages ?? 1,
    },
  };
}

/**
 * GET /api/begs/my-begs — current user's requests (Bearer required).
 */
export async function getMyBegs(
  accessToken: string,
  options?: { page?: number; limit?: number }
): Promise<GetBegsFeedResult> {
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 50;
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(limit));

  const res = await fetch(`${apiUrl('/api/begs/my-begs')}?${params.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: {
      begs: BegFeedItem[];
      pagination?: { page: number; limit: number; total: number; pages: number };
    };
  };

  if (!res.ok || data.success !== true) {
    throw new PlizApiError(data.message ?? `Request failed (${res.status})`, res.status);
  }

  const begs = (data.data?.begs ?? []).map(normalizeBegFeedItem);
  const p = data.data?.pagination;
  return {
    begs,
    pagination: {
      page: p?.page ?? page,
      limit: p?.limit ?? limit,
      total: p?.total ?? begs.length,
      pages: p?.pages ?? 1,
    },
  };
}

function categoryIconForBeg(beg: BegFeedItem): keyof typeof Ionicons.glyphMap {
  const uiId = apiCategorySlugToUiCategoryId(begCategorySlug(beg));
  const cat = REQUEST_CATEGORIES.find((c) => c.id === uiId);
  return (cat?.icon ?? 'help-outline') as keyof typeof Ionicons.glyphMap;
}

/** Map GET /api/begs/my-begs item → Activity “Requests” row. */
export function begFeedItemToActivityRequest(beg: BegFeedItem): ActivityRequest {
  return {
    id: beg.id,
    title: begHeadline(beg),
    timeAgo: formatBegCreatedTimeAgo(beg.createdAt),
    expiresLabel: !beg.approved
      ? 'After approval'
      : formatBegExpiresLabel(beg.expiresAt),
    status: mapBegStatusToActivityStatus(beg),
    begStatus: beg.status,
    approved: beg.approved === true,
    isWithdrawn: beg.isWithdrawn === true,
    expiresAt: beg.expiresAt,
    amount: Math.round(Number(beg.amountRequested) || 0),
    amountRaised: Math.round(Number(beg.amountRaised) || 0),
    categoryId: apiCategorySlugToUiCategoryId(begCategorySlug(beg)),
    categoryLabel: begCategoryLabel(beg),
    icon: categoryIconForBeg(beg),
  };
}

export function summarizeActivityRequests(begs: BegFeedItem[]): {
  total: number;
  funded: number;
  active: number;
} {
  const total = begs.length;
  let funded = 0;
  let active = 0;
  for (const b of begs) {
    const uiStatus = mapBegStatusToActivityStatus(b);
    if (uiStatus === 'funded') funded += 1;
    if (uiStatus === 'active') active += 1;
  }
  return { total, funded, active };
}

/** Listing label: "First Last", or fallbacks when profile names are missing. */
export function feedBegListingName(beg: BegFeedItem): string {
  if (beg.isAnonymous) {
    const dn = beg.displayName?.trim();
    return dn || 'Anonymous';
  }
  const first = beg.firstName?.trim() ?? '';
  const last = beg.lastName?.trim() ?? '';
  const combined = `${first} ${last}`.trim();
  if (combined) return combined;
  const legacy = (beg.displayName?.trim() || beg.username?.trim() || '').trim();
  return legacy || 'Member';
}

/** Avatar letter: first character of first name only; otherwise first char of fallback name. */
export function feedBegAvatarLetter(beg: BegFeedItem): string {
  if (beg.isAnonymous) return '?';
  const first = beg.firstName?.trim();
  if (first && first.length > 0) {
    return first[0]!.toUpperCase();
  }
  const fallback = feedBegListingName(beg);
  const ch = fallback.trim()[0];
  return ch ? ch.toUpperCase() : '?';
}

function begHeadline(beg: BegFeedItem): string {
  return beg.title?.trim() || beg.description?.trim() || 'Request';
}

/** Human-readable time until expiry for dashboard cards. */
export function formatBegExpiresLabel(iso: string | undefined): string {
  if (!iso) return '—';
  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return '—';
  const ms = end - Date.now();
  if (ms <= 0) return 'Expired';
  const hours = Math.ceil(ms / 3600000);
  if (hours < 24) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  if (days === 1) return '1 day left';
  return `${days} days left`;
}

function normalizeBegFeedItem(beg: BegFeedItem): BegFeedItem {
  const ownerAvatarUrl =
    beg.ownerAvatarUrl?.trim() ||
    beg.owner_avatar_url?.trim() ||
    undefined;
  return ownerAvatarUrl ? { ...beg, ownerAvatarUrl } : beg;
}

function mapBegAvatar(beg: BegFeedItem): string | null {
  if (beg.isAnonymous) return null;
  const url = beg.ownerAvatarUrl?.trim() || beg.owner_avatar_url?.trim();
  return url || null;
}

/** Map feed API item to browse card model. */
export function feedBegToBrowseRequest(beg: BegFeedItem): BrowseRequest {
  const name = feedBegListingName(beg);
  const initial = feedBegAvatarLetter(beg);
  const tr = beg.timeRemaining ?? '—';
  const timeLeft = tr === 'Expired' ? 'Expired' : `${tr} left`;
  const text = begHeadline(beg);

  const raised = Math.round(Number(beg.amountRaised) || 0);
  const goal = Math.round(Number(beg.amountRequested) || 0);
  const pct =
    beg.percentFunded ??
    (goal > 0 ? Math.round((raised / goal) * 100) : 0);

  return {
    id: beg.id,
    name,
    initial,
    avatarColor: avatarColorFromSeed(beg.userId || beg.id),
    avatarUrl: mapBegAvatar(beg),
    timeLeft,
    categoryId: apiCategorySlugToUiCategoryId(begCategorySlug(beg)),
    categoryLabel: begCategoryLabel(beg),
    text,
    excerpt: beg.description?.trim() || '',
    raised,
    goal,
    percent: Math.min(100, Math.max(0, pct)),
    evidenceCount: Math.max(0, Number(beg.evidenceCount) || 0),
    reactionCount: Math.max(0, Number(beg.reactionCount) || 0),
    commentCount: Math.max(0, Number(beg.commentCount) || 0),
    createdAt: beg.createdAt,
    expiresAt: beg.expiresAt,
    ownerUserId: beg.userId,
    canDonate: begAcceptsDonations(beg),
    approved: beg.approved,
    begStatus: beg.status,
    allowReshare: beg.allowReshare !== false,
    badge: verifiedBadgeForBeg(beg.approved),
    ownerKycVerified: Boolean(beg.ownerKycVerified),
  };
}

/** Relative time label for dashboard (e.g. "2h ago"). */
export function formatBegCreatedTimeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'Recently';
  const diffMs = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

/** Map feed item → home trending card. */
export function feedBegToTrendingRequest(beg: BegFeedItem): TrendingRequest {
  const name = feedBegListingName(beg);
  const initial = feedBegAvatarLetter(beg);
  const raised = Math.round(Number(beg.amountRaised) || 0);
  const goal = Math.round(Number(beg.amountRequested) || 0);
  const pct =
    beg.percentFunded ??
    (goal > 0 ? Math.round((raised / goal) * 100) : 0);
  const text = begHeadline(beg);

  return {
    id: beg.id,
    name,
    initial,
    avatarColor: avatarColorFromSeed(beg.userId || beg.id),
    avatarUrl: mapBegAvatar(beg),
    timeAgo: formatBegCreatedTimeAgo(beg.createdAt),
    expiresInLabel: formatBegExpiresLabel(beg.expiresAt),
    text,
    excerpt: beg.description?.trim() || '',
    raised,
    goal,
    percent: Math.min(100, Math.max(0, pct)),
    categoryLabel: begCategoryLabel(beg),
    evidenceCount: Math.max(0, Number(beg.evidenceCount) || 0),
    reactionCount: Math.max(0, Number(beg.reactionCount) || 0),
    commentCount: Math.max(0, Number(beg.commentCount) || 0),
    createdAt: beg.createdAt,
    ownerUserId: beg.userId,
    canDonate: begAcceptsDonations(beg),
    approved: beg.approved,
    begStatus: beg.status,
    allowReshare: beg.allowReshare !== false,
    badge: verifiedBadgeForBeg(beg.approved),
    ownerKycVerified: Boolean(beg.ownerKycVerified),
  };
}

const TRENDING_SOURCE_LIMIT = 40;
const DEFAULT_TRENDING_COUNT = 5;

/**
 * Load trending begs for the home dashboard: GET /api/begs, then rank by
 * funding % (then amount raised, then recency).
 */
export async function getTrendingBegs(
  displayLimit = DEFAULT_TRENDING_COUNT,
  accessToken?: string | null
): Promise<TrendingRequest[]> {
  const { begs } = await getBegsFeed({
    page: 1,
    limit: TRENDING_SOURCE_LIMIT,
    accessToken,
  });
  const mapped = begs.map(feedBegToTrendingRequest);
  mapped.sort((a, b) => {
    if (b.percent !== a.percent) return b.percent - a.percent;
    if (b.raised !== a.raised) return b.raised - a.raised;
    const ac = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bc = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bc - ac;
  });
  return mapped.slice(0, displayLimit);
}

/**
 * GET /api/begs/:id — public beg detail (same shape as feed items).
 */
export async function getBegById(
  begId: string,
  accessToken?: string | null
): Promise<BegFeedItem> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (accessToken?.trim()) {
    headers.Authorization = `Bearer ${accessToken.trim()}`;
  }

  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}`), {
    method: 'GET',
    headers,
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as {
    success?: boolean;
    message?: string;
    data?: { beg: BegFeedItem };
  };

  if (!res.ok || data.success !== true || !data.data?.beg) {
    throw new PlizApiError(
      data.message ??
        (res.status === 404 ? 'Request not found' : `Request failed (${res.status})`),
      res.status
    );
  }

  return normalizeBegFeedItem(data.data.beg);
}

/** Map API beg → request detail screen model (engagement counts are placeholders until API exists). */
export function begFeedItemToRequestDetail(beg: BegFeedItem): RequestDetail {
  const name = feedBegListingName(beg);
  const initial = feedBegAvatarLetter(beg);
  const raised = Math.round(Number(beg.amountRaised) || 0);
  const goal = Math.round(Number(beg.amountRequested) || 0);
  const pct =
    beg.percentFunded ??
    (goal > 0 ? Math.round((raised / goal) * 100) : 0);
  const titleLine = beg.title?.trim() ?? '';
  const descLine = beg.description?.trim() ?? '';
  const text = titleLine || descLine || 'Request';
  const fullDescription = descLine || (titleLine ? '' : 'No details provided.');

  const tr = beg.timeRemaining ?? '—';
  const timeRemaining =
    tr === 'Expired'
      ? 'Expired'
      : tr === 'Pending approval'
        ? 'Pending approval'
        : / left$/i.test(tr)
          ? tr
          : `${tr} left`;

  const canDonate = beg.approved && !isBegPastOrClosedForDonorNav(beg);

  return {
    id: beg.id,
    ownerUserId: beg.userId,
    isAnonymous: Boolean(beg.isAnonymous),
    name,
    initial,
    avatarColor: avatarColorFromSeed(beg.userId || beg.id),
    avatarUrl: mapBegAvatar(beg),
    timeLeft: timeRemaining,
    categoryId: apiCategorySlugToUiCategoryId(begCategorySlug(beg)),
    categoryLabel: begCategoryLabel(beg),
    title: titleLine || undefined,
    text,
    raised,
    goal,
    percent: Math.min(100, Math.max(0, pct)),
    createdAt: beg.createdAt,
    expiresAt: beg.expiresAt,
    fullDescription,
    timeAgo: formatBegCreatedTimeAgo(beg.createdAt),
    timeRemaining,
    thumbsUp: 0,
    hearts: 0,
    gifts: 0,
    crowns: 0,
    messages: 0,
    approved: beg.approved,
    approvedAt: beg.approvedAt ?? null,
    ownerEditedAt: beg.ownerEditedAt ?? null,
    canDonate,
    allowReshare: beg.allowReshare !== false,
    viewerDonation: beg.viewerDonation ?? null,
    begStatus: beg.status,
    isWithdrawn: Boolean(beg.isWithdrawn),
    badge: verifiedBadgeForBeg(beg.approved),
    ownerKycVerified: Boolean(beg.ownerKycVerified),
  };
}

export type HiddenBegRow = {
  id: string;
  title?: string | null;
  description: string;
  status: string;
  amountRequested: number;
  amountRaised: number;
  category: { name: string; icon: string | null };
  hiddenAt: string;
};

export type GetHiddenBegsResult = {
  hiddenBegs: HiddenBegRow[];
  total: number;
  pages: number;
};

export async function hideBeg(accessToken: string, begId: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/hide`), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: isWebAuthEnvironment() ? 'include' : 'omit',
  });

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    if (!res.ok) throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as { success?: boolean } | null;
  if (!res.ok || data?.success === false) {
    throw apiFailureFromResponseJson(json, res.status);
  }
}

export async function unhideBeg(accessToken: string, begId: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/begs/${encodeURIComponent(begId)}/hide`), {
    method: 'DELETE',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: isWebAuthEnvironment() ? 'include' : 'omit',
  });

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    if (!res.ok) throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as { success?: boolean } | null;
  if (!res.ok || data?.success === false) {
    throw apiFailureFromResponseJson(json, res.status);
  }
}

export async function getHiddenBegs(
  accessToken: string,
  page = 1,
  limit = 50
): Promise<GetHiddenBegsResult> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  const res = await fetch(apiUrl(`/api/begs/hidden?${params}`), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: isWebAuthEnvironment() ? 'include' : 'omit',
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PlizApiError('Invalid response from server', res.status);
  }

  const data = json as { success?: boolean; data?: GetHiddenBegsResult };
  if (!res.ok || data.success !== true || !data.data) {
    throw apiFailureFromResponseJson(json, res.status);
  }

  return {
    hiddenBegs: Array.isArray(data.data.hiddenBegs) ? data.data.hiddenBegs : [],
    total: data.data.total ?? 0,
    pages: data.data.pages ?? 1,
  };
}
