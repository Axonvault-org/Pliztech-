import { Platform, Share } from 'react-native';

const BLOCKED_STATUSES = new Set(['deleted', 'cancelled', 'rejected']);

/** Public page for a request. Recipients land on the original request. */
export function requestPublicUrl(requestId: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin.replace(/\/$/, '')}/request/${requestId}?plz_share=1`;
  }
  const base = (
    process.env.EXPO_PUBLIC_FRONTEND_URL?.trim() ||
    process.env.EXPO_PUBLIC_WEB_APP_URL?.trim() ||
    (__DEV__ ? 'http://localhost:8081' : 'https://app.plz.ng')
  ).replace(/\/$/, '');
  return `${base}/request/${requestId}?plz_share=1`;
}

export function requestShareMessage(title: string, requestId: string): string {
  const headline = title.trim() || 'Request on Plz';
  return `${headline}\n${requestPublicUrl(requestId)}`;
}

/**
 * The requester can always share an approved request.
 * Other people can share it only when the requester has left resharing on.
 * Pending, deleted, cancelled, and rejected requests are not shareable.
 */
export function canUserShareRequest(input: {
  isOwner: boolean;
  approved: boolean;
  status?: string | null;
  allowReshare: boolean;
}): boolean {
  if (!input.approved) return false;
  if (input.status && BLOCKED_STATUSES.has(input.status)) return false;
  if (input.isOwner) return true;
  return input.allowReshare;
}

/** Open the phone share sheet with this request link. Does not change the request. */
export async function shareRequestLink(title: string, requestId: string): Promise<void> {
  const message = requestShareMessage(title, requestId);
  const url = requestPublicUrl(requestId);
  await Share.share(Platform.OS === 'ios' ? { message, url } : { message });
}
