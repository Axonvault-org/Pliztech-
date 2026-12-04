import type { QueryClient } from '@tanstack/react-query';

import type { BegFeedItem } from '@/lib/api/beg';
import type { TrendingRequest } from '@/lib/types/home';

type FeedQueryData = { begs?: BegFeedItem[] } | BegFeedItem[] | undefined;

function isBegFeedItem(value: unknown): value is BegFeedItem {
  if (!value || typeof value !== 'object') return false;
  const category = (value as BegFeedItem).category;
  return typeof category?.slug === 'string';
}

function begsFromFeedData(data: FeedQueryData): BegFeedItem[] {
  if (!data) return [];
  const rows = Array.isArray(data) ? data : data.begs ?? [];
  return rows.filter(isBegFeedItem);
}

/** Reuse a beg from any cached feed/trending query for instant detail placeholder. */
export function findBegInFeedCache(
  queryClient: QueryClient,
  begId: string
): BegFeedItem | undefined {
  if (!begId) return undefined;

  const feedEntries = queryClient.getQueriesData<FeedQueryData>({
    queryKey: ['begs', 'feed'],
  });
  for (const [, data] of feedEntries) {
    const hit = begsFromFeedData(data).find((b) => b.id === begId);
    if (hit) return hit;
  }

  const trendingEntries = queryClient.getQueriesData<BegFeedItem[]>({
    queryKey: ['begs', 'trending'],
  });
  for (const [, data] of trendingEntries) {
    const hit = data?.find((b) => isBegFeedItem(b) && b.id === begId);
    if (hit) return hit;
  }

  return undefined;
}

/** Keep the comment count on cached feed and trending cards in step with the thread. */
export function setCachedBegCommentCount(
  queryClient: QueryClient,
  begId: string,
  commentCount: number
): void {
  if (!begId) return;

  queryClient.setQueriesData<BegFeedItem[]>({ queryKey: ['begs', 'feed'] }, (data) => {
    if (!Array.isArray(data)) return data;
    let changed = false;
    const next = data.map((beg) => {
      if (beg?.id !== begId || beg.commentCount === commentCount) return beg;
      changed = true;
      return { ...beg, commentCount };
    });
    return changed ? next : data;
  });

  queryClient.setQueriesData<TrendingRequest[]>({ queryKey: ['begs', 'trending'] }, (data) => {
    if (!Array.isArray(data)) return data;
    let changed = false;
    const next = data.map((request) => {
      if (request?.id !== begId || request.commentCount === commentCount) return request;
      changed = true;
      return { ...request, commentCount };
    });
    return changed ? next : data;
  });
}
