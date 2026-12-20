import type { OAuthLoginSuccessData } from '@/lib/api/types';
import { setTokens } from '@/lib/auth/access-token';
import { markBiometricUnlocked, rememberBiometricSession } from '@/lib/auth/biometric';
import { resetSessionRecoveryState } from '@/lib/auth/session-expired';
import { enterAuthenticatedApp } from '@/lib/navigation/auth-navigation';

/**
 * Store tokens, refresh `/me`, and enter the app (profile completion deferred until needed).
 */
export async function applyOAuthLoginResult(
  result: OAuthLoginSuccessData,
  refreshUser: () => Promise<void>
): Promise<void> {
  await setTokens(result.accessToken, result.refreshToken);
  await rememberBiometricSession(result.refreshToken);
  resetSessionRecoveryState();
  markBiometricUnlocked();
  await refreshUser();
  enterAuthenticatedApp('/(tabs)/(main)' as import('expo-router').Href);
}
