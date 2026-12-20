import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { apiUrl } from '@/constants/api';
import { compareVersions } from '@/lib/app-update/version';

const SKIPPED_KEY = 'pliz_update_skipped';

type AppVersionInfo = {
  latestVersion: string;
  minimumVersion: string;
  iosStoreUrl: string;
  androidStoreUrl: string;
};

type UpdatePrompt = {
  required: boolean;
  latestVersion: string;
  storeUrl: string;
};

function installedVersion(): string {
  return Constants.expoConfig?.version?.trim() || '0.0.0';
}

async function loadVersionInfo(): Promise<AppVersionInfo | null> {
  try {
    const response = await fetch(apiUrl('/api/app-version'), {
      headers: { Accept: 'application/json' },
    });
    const json = (await response.json()) as { success?: boolean; data?: AppVersionInfo };
    if (!response.ok || json.success !== true || !json.data?.latestVersion) return null;
    return json.data;
  } catch {
    return null;
  }
}

export function AppUpdateGate({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<UpdatePrompt | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    let cancelled = false;

    const check = async () => {
      const info = await loadVersionInfo();
      if (cancelled || !info) return;

      const current = installedVersion();
      const storeUrl = Platform.OS === 'ios' ? info.iosStoreUrl : info.androidStoreUrl;
      if (!storeUrl) return;

      if (compareVersions(current, info.minimumVersion) < 0) {
        setPrompt({ required: true, latestVersion: info.latestVersion, storeUrl });
        return;
      }

      if (compareVersions(current, info.latestVersion) >= 0) {
        setPrompt(null);
        return;
      }

      const skipped = await SecureStore.getItemAsync(SKIPPED_KEY).catch(() => null);
      if (cancelled) return;
      if (skipped === info.latestVersion) {
        setPrompt(null);
        return;
      }

      setPrompt({ required: false, latestVersion: info.latestVersion, storeUrl });
    };

    void check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  const openStore = () => {
    if (!prompt) return;
    void Linking.openURL(prompt.storeUrl);
  };

  const dismiss = () => {
    if (!prompt || prompt.required) return;
    const version = prompt.latestVersion;
    setPrompt(null);
    void SecureStore.setItemAsync(SKIPPED_KEY, version).catch(() => undefined);
  };

  return (
    <>
      {children}
      <Modal visible={prompt != null} transparent animationType="fade" onRequestClose={dismiss}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Text style={styles.title}>
              {prompt?.required ? 'Update required' : 'New version available'}
            </Text>
            <Text style={styles.body}>
              {prompt?.required
                ? 'This version of Plz can no longer be used. Update to continue.'
                : 'Update Plz to get the latest features.'}
            </Text>
            <Pressable style={styles.updateButton} onPress={openStore} accessibilityRole="button">
              <Text style={styles.updateLabel}>Update now</Text>
            </Pressable>
            {prompt && !prompt.required ? (
              <Pressable style={styles.laterButton} onPress={dismiss} accessibilityRole="button">
                <Text style={styles.laterLabel}>Later</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    textAlign: 'center',
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
    textAlign: 'center',
  },
  updateButton: {
    marginTop: 18,
    alignSelf: 'stretch',
    backgroundColor: '#2E8BEA',
    borderRadius: 12,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  laterButton: {
    marginTop: 8,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterLabel: {
    color: '#6B7280',
    fontSize: 15,
    fontWeight: '600',
  },
});
