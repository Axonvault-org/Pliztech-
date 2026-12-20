import { requireOptionalNativeModule } from 'expo-modules-core';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const FACIAL_RECOGNITION = 2;
const FINGERPRINT = 1;
const ENABLED_KEY = 'pliz_biometric_login';
const DECLINED_KEY = 'pliz_biometric_login_off';
const BIOMETRIC_REFRESH_KEY = 'pliz_biometric_refresh';

type NativeAuth = {
  hasHardwareAsync?: () => Promise<boolean>;
  isEnrolledAsync?: () => Promise<boolean>;
  supportedAuthenticationTypesAsync?: () => Promise<number[]>;
  authenticateAsync?: (options: {
    promptMessage: string;
    cancelLabel: string;
    fallbackLabel?: string;
    disableDeviceFallback?: boolean;
  }) => Promise<{ success: boolean }>;
};

let unlockedThisLaunch = false;
let nativeLoaded = false;
let nativeAuth: NativeAuth | null = null;

/** Returns null on a dev client that was built before this module was added. */
function loadNativeAuth(): NativeAuth | null {
  if (nativeLoaded) return nativeAuth;
  nativeLoaded = true;
  nativeAuth = requireOptionalNativeModule<NativeAuth>('ExpoLocalAuthentication');
  return nativeAuth;
}

export type BiometricAvailability = {
  available: boolean;
  label: string;
};

export function markBiometricUnlocked(): void {
  unlockedThisLaunch = true;
}

export function isBiometricUnlocked(): boolean {
  return unlockedThisLaunch;
}

function deviceBiometricLabel(): string {
  return Platform.OS === 'ios' ? 'Face ID' : 'fingerprint';
}

export function isBiometricModulePresent(): boolean {
  return loadNativeAuth() != null;
}

export async function getBiometricAvailability(): Promise<BiometricAvailability> {
  const native = loadNativeAuth();
  if (!native?.hasHardwareAsync || !native.isEnrolledAsync || !native.supportedAuthenticationTypesAsync) {
    return { available: false, label: deviceBiometricLabel() };
  }
  try {
    const [hardware, enrolled, types] = await Promise.all([
      native.hasHardwareAsync(),
      native.isEnrolledAsync(),
      native.supportedAuthenticationTypesAsync(),
    ]);
    const facial = types.includes(FACIAL_RECOGNITION);
    const fingerprint = types.includes(FINGERPRINT);
    const label = facial
      ? Platform.OS === 'ios'
        ? 'Face ID'
        : 'face unlock'
      : fingerprint
        ? Platform.OS === 'ios'
          ? 'Touch ID'
          : 'fingerprint'
        : 'biometrics';
    return { available: hardware && enrolled, label };
  } catch {
    return { available: false, label: 'biometrics' };
  }
}

export async function isBiometricLoginEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(ENABLED_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function getBiometricRefreshToken(): Promise<string | null> {
  try {
    const value = await SecureStore.getItemAsync(BIOMETRIC_REFRESH_KEY);
    return value?.trim() || null;
  } catch {
    return null;
  }
}

/** Keeps the Face ID session current when the app rotates the refresh token. */
export async function syncBiometricRefreshToken(refreshToken: string): Promise<void> {
  const next = refreshToken.trim();
  if (!next || !(await isBiometricLoginEnabled())) return;
  await SecureStore.setItemAsync(BIOMETRIC_REFRESH_KEY, next);
}

/** After a password or Google/Apple sign-in, allow Face ID to restore this session. */
export async function rememberBiometricSession(refreshToken: string): Promise<void> {
  const next = refreshToken.trim();
  if (!next || !isBiometricModulePresent()) return;
  try {
    if ((await SecureStore.getItemAsync(DECLINED_KEY)) === '1') return;
  } catch {
    return;
  }
  const availability = await getBiometricAvailability();
  if (!availability.available) return;
  await SecureStore.setItemAsync(ENABLED_KEY, '1');
  await SecureStore.setItemAsync(BIOMETRIC_REFRESH_KEY, next);
}

export async function clearBiometricSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ENABLED_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_KEY).catch(() => undefined),
  ]);
}

export async function promptBiometricLogin(label: string): Promise<boolean> {
  const native = loadNativeAuth();
  if (!native?.authenticateAsync) return false;
  try {
    const result = await native.authenticateAsync({
      promptMessage: `Log in to Plz with ${label}`,
      cancelLabel: 'Cancel',
      fallbackLabel: 'Use passcode',
      disableDeviceFallback: false,
    });
    if (result.success) {
      unlockedThisLaunch = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function enableBiometricLogin(): Promise<{ ok: boolean; message?: string }> {
  if (!loadNativeAuth()) {
    return {
      ok: false,
      message: 'Rebuild the app before Face ID or fingerprint can be used on this device.',
    };
  }
  const availability = await getBiometricAvailability();
  if (!availability.available) {
    return {
      ok: false,
      message: 'Set up fingerprint or face unlock on this phone first.',
    };
  }
  const accepted = await promptBiometricLogin(availability.label);
  if (!accepted) {
    return { ok: false, message: 'Biometric login was not turned on.' };
  }
  await SecureStore.setItemAsync(ENABLED_KEY, '1');
  try {
    await SecureStore.deleteItemAsync(DECLINED_KEY);
  } catch {
    /* not set */
  }
  return { ok: true };
}

export async function disableBiometricLogin(): Promise<void> {
  await SecureStore.setItemAsync(DECLINED_KEY, '1');
  await clearBiometricSession();
}
