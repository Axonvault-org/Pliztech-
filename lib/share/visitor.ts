import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'plz_share_visitor';

function randomVisitorId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A random id for this browser or phone. It is not an account id. */
export async function getShareVisitorId(): Promise<string> {
  if (Platform.OS === 'web') {
    try {
      const existing = window.localStorage.getItem(KEY);
      if (existing) return existing;
      const created = randomVisitorId();
      window.localStorage.setItem(KEY, created);
      return created;
    } catch {
      return randomVisitorId();
    }
  }
  try {
    const existing = await SecureStore.getItemAsync(KEY);
    if (existing) return existing;
    const created = randomVisitorId();
    await SecureStore.setItemAsync(KEY, created);
    return created;
  } catch {
    return randomVisitorId();
  }
}

/** Hostname only. The path and query are left out. */
export function shareReferrerHost(): string | undefined {
  if (typeof document === 'undefined' || !document.referrer) return undefined;
  try {
    return new URL(document.referrer).hostname;
  } catch {
    return undefined;
  }
}
