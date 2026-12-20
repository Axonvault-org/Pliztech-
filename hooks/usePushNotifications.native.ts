import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useQueryClient } from '@tanstack/react-query';

import { getNotificationPreferences } from '@/lib/api/notification-preferences';
import { registerPushToken, unregisterPushToken } from '@/lib/api/push-token';
import { queryKeys } from '@/lib/query/query-keys';
import { invalidateSupportFromPushData } from '@/lib/realtime/support-chat-invalidate';
import { navigateFromPushNotificationData } from '@/lib/navigation/push-notification-navigation';
import { setAppIconBadge } from '@/lib/notifications/app-icon-badge';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let lastRegisteredToken: string | null = null;

/** Dedupe cold-start replay + listener double-fire for the same OS notification tap. */
const handledNotificationResponseIds = new Set<string>();
let coldStartNotificationChecked = false;

function notificationResponseId(
  response: Notifications.NotificationResponse
): string {
  const requestId = response.notification.request.identifier;
  const actionId = response.actionIdentifier ?? 'default';
  return `${requestId}:${actionId}`;
}

function handleNotificationResponse(response: Notifications.NotificationResponse): void {
  const id = notificationResponseId(response);
  if (handledNotificationResponseIds.has(id)) return;
  handledNotificationResponseIds.add(id);

  const data = response.notification.request.content.data as
    | Record<string, unknown>
    | undefined;
  navigateFromPushNotificationData(data);
}

async function handleColdStartNotificationResponse(): Promise<void> {
  if (coldStartNotificationChecked) return;
  coldStartNotificationChecked = true;

  const initialUrl = await Linking.getInitialURL();
  if (initialUrl && shouldSkipColdStartPushNavigation(initialUrl)) {
    return;
  }

  const response = await Notifications.getLastNotificationResponseAsync();
  if (response) {
    handleNotificationResponse(response);
  }
}

/** Deep-link entry points handle their own navigation — do not replay stale push taps. */
function shouldSkipColdStartPushNavigation(url: string): boolean {
  const path = (Linking.parse(url).path ?? '').replace(/^\//, '');
  return (
    path === 'handoff' ||
    path.startsWith('handoff/') ||
    path === 'payment/callback' ||
    path.startsWith('payment/callback') ||
    path === 'verify-email' ||
    path.startsWith('verify-email/')
  );
}

export function getLastRegisteredPushToken(): string | null {
  return lastRegisteredToken;
}

export async function clearRegisteredPushTokenOnLogout(): Promise<void> {
  await setAppIconBadge(0);
  if (!lastRegisteredToken) return;
  try {
    await unregisterPushToken(lastRegisteredToken);
  } catch {
    /* best effort */
  }
  lastRegisteredToken = null;
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Plz notifications',
      importance: Notifications.AndroidImportance.HIGH,
      showBadge: true,
    });
  }
}

async function resolveExpoPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null;

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;

  if (!projectId || typeof projectId !== 'string') {
    return null;
  }

  const current = await Notifications.getPermissionsAsync();
  let finalStatus = current.status;
  const badgeMissing = Platform.OS === 'ios' && current.ios?.allowsBadge === false;
  if (current.status !== 'granted' || badgeMissing) {
    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    finalStatus = requested.status;
  }
  if (finalStatus !== 'granted') {
    return null;
  }

  await ensureAndroidChannel();
  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  return tokenResult.data;
}

export async function syncPushTokenRegistration(): Promise<void> {
  try {
    const prefs = await getNotificationPreferences();
    if (!prefs.pushEnabled) {
      if (lastRegisteredToken) {
        await unregisterPushToken(lastRegisteredToken);
        lastRegisteredToken = null;
      }
      return;
    }

    const token = await resolveExpoPushToken();
    if (!token) return;

    await registerPushToken({
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      appVersion: Constants.expoConfig?.version,
    });
    lastRegisteredToken = token;
  } catch {
    /* non-blocking */
  }
}

/** Register listeners and sync token when user is authenticated. */
export function usePushNotifications(enabled: boolean): void {
  const queryClient = useQueryClient();
  const responseListener = useRef<Notifications.EventSubscription | null>(null);
  const receivedListener = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    if (!enabled) return;

    void syncPushTokenRegistration();

    void handleColdStartNotificationResponse();

    receivedListener.current = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      invalidateSupportFromPushData(queryClient, data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount });
    });

    responseListener.current = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        handleNotificationResponse(response);
      }
    );

    return () => {
      receivedListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [enabled, queryClient]);
}
