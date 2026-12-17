import { router, type Href } from 'expo-router';

/**
 * After payment checkout — always return to the request detail screen so donors
 * see the request they supported (with viewer donation summary when logged in).
 */
export function navigateToRequestDetailAfterDonation(begId: string): void {
  const id = begId.trim();
  if (!id) {
    router.replace('/(tabs)/(main)' as Href);
    return;
  }

  router.replace('/(tabs)/(main)' as Href);
  router.push({
    pathname: '/(tabs)/request/[id]',
    params: { id },
  } as Href);
}

/**
 * Open the request screen for an active or closed request.
 *
 * **`ensureHomeBehindDetail`**: reset the tab stack to home, then push the request so **Back**
 * returns to the feed (needed after root `/payment/callback` used `replace` and left no history).
 */
export async function navigateToBegDetailOrPastOverlay(
  begId: string,
  options?: { replace?: boolean; ensureHomeBehindDetail?: boolean }
): Promise<void> {
  const id = begId.trim();
  const ensureHomeBehindDetail = options?.ensureHomeBehindDetail ?? false;
  const nav = options?.replace ? router.replace : router.push;

  if (!id) {
    router.replace('/(tabs)/(main)' as Href);
    return;
  }

  const requestHref = {
    pathname: '/(tabs)/request/[id]',
    params: { id },
  } as Href;

  if (ensureHomeBehindDetail) {
    router.replace('/(tabs)/(main)' as Href);
    router.push(requestHref);
  } else {
    nav(requestHref);
  }
}
