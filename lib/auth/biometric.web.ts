export type BiometricAvailability = {
  available: boolean;
  label: string;
};

export function markBiometricUnlocked(): void {}

export function isBiometricUnlocked(): boolean {
  return true;
}

export async function getBiometricAvailability(): Promise<BiometricAvailability> {
  return { available: false, label: 'biometrics' };
}

export async function isBiometricLoginEnabled(): Promise<boolean> {
  return false;
}

export async function getBiometricRefreshToken(): Promise<string | null> {
  return null;
}

export async function syncBiometricRefreshToken(_refreshToken: string): Promise<void> {}

export async function rememberBiometricSession(_refreshToken: string): Promise<void> {}

export async function clearBiometricSession(): Promise<void> {}

export function isBiometricModulePresent(): boolean {
  return false;
}

export async function promptBiometricLogin(_label: string): Promise<boolean> {
  return false;
}

export async function enableBiometricLogin(): Promise<{ ok: boolean; message?: string }> {
  return { ok: false, message: 'Biometric login is available on the phone app.' };
}

export async function disableBiometricLogin(): Promise<void> {}
