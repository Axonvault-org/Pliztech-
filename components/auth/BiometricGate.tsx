import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { useCurrentUser } from '@/contexts/CurrentUserContext';
import {
  getBiometricAvailability,
  isBiometricLoginEnabled,
  isBiometricUnlocked,
  markBiometricUnlocked,
  promptBiometricLogin,
} from '@/lib/auth/biometric';
import { enterLogin } from '@/lib/navigation/auth-navigation';

const BLUE = '#2E8BEA';

/**
 * On a cold start with a saved session, ask for Face ID or fingerprint before the app is used.
 * A password sign-in in this same launch skips the prompt.
 */
export function BiometricGate({ children }: { children: React.ReactNode }) {
  const { user, isLoading, signOut } = useCurrentUser();
  const sawSignedOut = useRef(false);
  const decided = useRef(false);
  const [phase, setPhase] = useState<'check' | 'open' | 'locked'>('check');
  const [label, setLabel] = useState('biometrics');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      sawSignedOut.current = true;
      setPhase('open');
      return;
    }
    if (sawSignedOut.current || isBiometricUnlocked()) {
      markBiometricUnlocked();
      setPhase('open');
      return;
    }
    if (decided.current) return;
    decided.current = true;

    void (async () => {
      const [enabled, availability] = await Promise.all([
        isBiometricLoginEnabled(),
        getBiometricAvailability(),
      ]);
      setLabel(availability.label);
      if (!enabled || !availability.available) {
        setPhase('open');
        return;
      }
      setPhase('locked');
      const ok = await promptBiometricLogin(availability.label);
      if (ok) setPhase('open');
    })();
  }, [user, isLoading]);

  const retry = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await promptBiometricLogin(label);
    setBusy(false);
    if (ok) setPhase('open');
  };

  const usePassword = async () => {
    if (busy) return;
    setBusy(true);
    await signOut();
    setBusy(false);
    enterLogin();
  };

  const hideApp = phase !== 'open' && Boolean(user);

  return (
    <View style={styles.fill}>
      {hideApp ? null : children}
      {phase === 'locked' ? (
        <View style={styles.cover}>
          <Text style={styles.title}>Unlock Plz</Text>
          <Text style={styles.subtitle}>Use {label} to continue.</Text>
          <Pressable
            style={styles.primary}
            onPress={() => void retry()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Unlock with ${label}`}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Try {label} again</Text>
            )}
          </Pressable>
          <Pressable
            onPress={() => void usePassword()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Sign in with password"
          >
            <Text style={styles.link}>Sign in with password</Text>
          </Pressable>
        </View>
      ) : hideApp ? (
        <View style={styles.cover} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    zIndex: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 28,
  },
  primary: {
    backgroundColor: BLUE,
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  link: {
    color: BLUE,
    fontSize: 15,
    fontWeight: '600',
  },
});
