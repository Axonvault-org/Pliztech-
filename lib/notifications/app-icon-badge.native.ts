import * as Notifications from 'expo-notifications';

/** Sets the number on the phone's home-screen app icon. */
export async function setAppIconBadge(count: number): Promise<void> {
  const next = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  try {
    await Notifications.setBadgeCountAsync(next);
  } catch {
    /* Launchers that do not support a count ignore this. */
  }
}
