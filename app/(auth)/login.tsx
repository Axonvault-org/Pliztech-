import { zodResolver } from '@hookform/resolvers/zod';
import { OAuthSocialSection } from '@/components/auth/OAuthSocialSection';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { z } from 'zod';

import { CTAButton } from '@/components/CTAButton';
import { FormTextInput } from '@/components/FormTextInput';
import { Screen } from '@/components/Screen';
import { formContentStyle } from '@/constants/layout';
import { useCurrentUser } from '@/contexts/CurrentUserContext';
import { login as loginRequest, refreshAccessToken, resendVerificationEmail } from '@/lib/api/auth';
import { PlizApiError, formatLoginErrorForUser } from '@/lib/api/types';
import { setTokens } from '@/lib/auth/access-token';
import {
  clearBiometricSession,
  getBiometricAvailability,
  getBiometricRefreshToken,
  isBiometricModulePresent,
  markBiometricUnlocked,
  promptBiometricLogin,
  rememberBiometricSession,
} from '@/lib/auth/biometric';
import { resetSessionRecoveryState } from '@/lib/auth/session-expired';
import {
  enterAuthenticatedApp,
} from '@/lib/navigation/auth-navigation';

const LOGO = require('@/assets/images/pliz-logo.png');

const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required').min(8, 'Password must be at least 8 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

const COLORS = {
  background: '#FFFFFF',
  brandBlue: '#2E8BEA',
  heading: '#1F2937',
  body: '#6B7280',
  link: '#2E8BEA',
  error: '#DC2626',
} as const;

export default function LoginScreen() {
  const { refreshUser } = useCurrentUser();
  const { registered, session, passwordReset, next } = useLocalSearchParams<{
    registered?: string;
    session?: string;
    passwordReset?: string;
    next?: string;
  }>();
  const returnTo = typeof next === 'string' && next.startsWith('/request/') ? next : null;
  const sessionExpired =
    session === 'expired' ||
    (Array.isArray(session) && session.some((s) => s === 'expired'));
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [apiMessage, setApiMessage] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendSubmitting, setResendSubmitting] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    getValues,
    setError,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSignIn = async (data: LoginFormData) => {
    setApiMessage(null);
    setUnverifiedEmail(null);
    setResendMessage(null);
    setIsSubmitting(true);
    try {
      const result = await loginRequest({
        email: data.email,
        password: data.password,
      });
      await setTokens(result.accessToken, result.refreshToken);
      await rememberBiometricSession(result.refreshToken);
      resetSessionRecoveryState();
      markBiometricUnlocked();
      await refreshUser();
      enterAuthenticatedApp((returnTo ?? '/(tabs)/(main)') as import('expo-router').Href);
    } catch (e) {
      if (e instanceof PlizApiError) {
        const emailVerificationRequired =
          e.status === 403 && e.message.toLowerCase().includes('verify');
        if (emailVerificationRequired) {
          setUnverifiedEmail(data.email.trim());
        }
        if (e.errors.length) {
          for (const item of e.errors) {
            if (item.field === 'email') {
              setError('email', { type: 'server', message: item.message });
            }
            if (item.field === 'password') {
              setError('password', { type: 'server', message: item.message });
            }
          }
        }
        if (e.errors.length === 0 || !e.errors.some((x) => x.field === 'email' || x.field === 'password')) {
          setApiMessage(formatLoginErrorForUser(e));
        }
      } else {
        setApiMessage(formatLoginErrorForUser(e));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const onResendVerification = async () => {
    const email = (unverifiedEmail || getValues('email')).trim();
    if (!email) {
      setApiMessage('Enter your email address so we can resend verification.');
      return;
    }
    setResendSubmitting(true);
    setResendMessage(null);
    try {
      const message = await resendVerificationEmail(email);
      setResendMessage(message);
      setApiMessage(null);
    } catch (e) {
      setResendMessage(formatLoginErrorForUser(e));
    } finally {
      setResendSubmitting(false);
    }
  };

  const onForgotPassword = () => {
    router.push('/(auth)/forgot-password' as import('expo-router').Href);
  };

  const onRegister = () => {
    router.push('/(auth)/register' as import('expo-router').Href);
  };

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    void (async () => {
      const availability = await getBiometricAvailability();
      if (!cancelled) setBiometricLabel(availability.label);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const onBiometricSignIn = async () => {
    if (!biometricLabel || biometricBusy) return;
    setApiMessage(null);
    setBiometricBusy(true);
    try {
      if (!isBiometricModulePresent()) {
        setApiMessage(`Rebuild the app to use ${biometricLabel} on this device.`);
        return;
      }
      const savedSession = await getBiometricRefreshToken();
      if (!savedSession) {
        setApiMessage(`Sign in with your password once. Next time you can use ${biometricLabel}.`);
        return;
      }
      const accepted = await promptBiometricLogin(biometricLabel);
      if (!accepted) return;
      try {
        const refreshed = await refreshAccessToken(savedSession);
        await setTokens(refreshed.accessToken, refreshed.refreshToken ?? savedSession);
      } catch {
        await clearBiometricSession();
        setApiMessage('That sign-in expired. Use your password.');
        return;
      }
      markBiometricUnlocked();
      resetSessionRecoveryState();
      await refreshUser();
      enterAuthenticatedApp((returnTo ?? '/(tabs)/(main)') as import('expo-router').Href);
    } catch (e) {
      setApiMessage(formatLoginErrorForUser(e));
    } finally {
      setBiometricBusy(false);
    }
  };

  return (
    <Screen backgroundColor={COLORS.background} scrollable>
      <View style={styles.content}>
          {/* Logo + brand name (logo centered; Plz left-aligned in content) */}
          <View style={styles.logoSection}>
            <Image source={LOGO} style={styles.logo} contentFit="contain" />
            
          </View>
          <Text style={styles.appName}>Plz</Text>
          <Text style={styles.welcomeTitle}>Welcome Back</Text>
          <Text style={styles.welcomeSubtitle}>
            Sign in to continue helping or receiving help
          </Text>

          {sessionExpired ? (
            <Text style={styles.sessionExpiredBanner} accessibilityLiveRegion="polite">
              Your session expired or your sign-in is no longer valid. Please sign in again.
            </Text>
          ) : null}

          {passwordReset === '1' ? (
            <Text style={styles.successBanner} accessibilityLiveRegion="polite">
              Password updated. Sign in with your new password.
            </Text>
          ) : null}

          {registered === '1' ? (
            <Text style={styles.successBanner}>
              Account created. Check your inbox and spam folder for the verification email — tap the
              link to sign in and start exploring Plz.
            </Text>
          ) : null}

          {apiMessage && !unverifiedEmail ? (
            <Text style={styles.apiError} accessibilityLiveRegion="polite">
              {apiMessage}
            </Text>
          ) : null}

          {unverifiedEmail ? (
            <View style={styles.verificationNotice} accessibilityLiveRegion="polite">
              <Text style={styles.verificationNoticeText}>
                {resendMessage || 'Please verify your email before logging in.'}{' '}
                <Text
                  style={[
                    styles.verificationNoticeLink,
                    resendSubmitting && styles.verificationNoticeLinkDisabled,
                  ]}
                  onPress={() => {
                    if (!resendSubmitting) void onResendVerification();
                  }}
                >
                  {resendSubmitting ? 'Sending…' : 'Resend Verification?'}
                </Text>
              </Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormTextInput
                  label="Email Address"
                  leftIcon="person-outline"
                  placeholder="you@example.com"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  error={errors.email?.message}
                  accessibilityLabel="Email address"
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormTextInput
                  label="Password"
                  leftIcon="lock-closed-outline"
                  placeholder="Enter your password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  secureTextEntry={!passwordVisible}
                  onToggleSecure={() => setPasswordVisible((v) => !v)}
                  error={errors.password?.message}
                  accessibilityLabel="Password"
                />
              )}
            />

            <View style={styles.forgotRow}>
              <Pressable
                onPress={onForgotPassword}
                accessibilityLabel="Forgot password"
                accessibilityRole="link"
              >
                <Text style={styles.forgotLink}>Forgot Password?</Text>
              </Pressable>
            </View>

            <CTAButton
              label={isSubmitting ? 'Signing in…' : 'Sign In'}
              onPress={handleSubmit(onSignIn)}
              variant="gradient"
              disabled={isSubmitting || oauthBusy || biometricBusy}
              accessibilityLabel="Sign in"
            />
            {biometricLabel ? (
              <Pressable
                style={styles.biometricButton}
                onPress={() => void onBiometricSignIn()}
                disabled={biometricBusy || isSubmitting || oauthBusy}
                accessibilityRole="button"
                accessibilityLabel={`Sign in with ${biometricLabel}`}
              >
                {biometricBusy ? (
                  <ActivityIndicator color={COLORS.brandBlue} />
                ) : (
                  <Text style={styles.biometricButtonText}>Log in with {biometricLabel}</Text>
                )}
              </Pressable>
            ) : null}
            {isSubmitting ? (
              <ActivityIndicator color={COLORS.brandBlue} style={styles.spinner} />
            ) : null}
          </View>

          <OAuthSocialSection
            refreshUser={refreshUser}
            onOAuthError={setApiMessage}
            onBusyChange={setOauthBusy}
          />

          <View style={styles.registerRow}>
            <Text style={styles.registerPrompt}>Don&apos;t have an Account? </Text>
            <Pressable onPress={onRegister} accessibilityLabel="Register" accessibilityRole="link">
              <Text style={styles.registerLink}>Register</Text>
            </Pressable>
          </View>
        </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    ...formContentStyle,
    alignItems: 'stretch',
    paddingBottom: 32,
  },
  logoSection: {
    alignItems: 'center',
    marginBottom: 8,
  },
  logo: {
    width: 72,
    height: 72,
  },
  appName: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.brandBlue,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  welcomeTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.heading,
    marginBottom: 8,
    textAlign: 'left',
    alignSelf: 'stretch',
  },
  welcomeSubtitle: {
    fontSize: 14,
    color: COLORS.body,
    marginBottom: 28,
    textAlign: 'left',
    alignSelf: 'stretch',
  },
  sessionExpiredBanner: {
    alignSelf: 'stretch',
    fontSize: 14,
    color: '#92400E',
    backgroundColor: '#FEF3C7',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    lineHeight: 20,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  successBanner: {
    alignSelf: 'stretch',
    fontSize: 14,
    color: '#166534',
    backgroundColor: '#DCFCE7',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    lineHeight: 20,
  },
  apiError: {
    alignSelf: 'stretch',
    fontSize: 14,
    color: COLORS.error,
    marginBottom: 12,
    textAlign: 'center',
  },
  verificationNotice: {
    alignSelf: 'stretch',
    backgroundColor: '#FEF3C7',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  verificationNoticeText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#92400E',
    textAlign: 'center',
  },
  verificationNoticeLink: {
    color: COLORS.link,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  verificationNoticeLinkDisabled: {
    opacity: 0.7,
  },
  spinner: {
    marginTop: 12,
  },
  biometricButton: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.brandBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  biometricButtonText: {
    color: COLORS.brandBlue,
    fontSize: 16,
    fontWeight: '600',
  },
  form: {
    width: '100%',
    marginBottom: 8,
  },
  forgotRow: {
    width: '100%',
    alignItems: 'flex-end',
    marginBottom: 24,
  },
  forgotLink: {
    fontSize: 14,
    color: COLORS.link,
    fontWeight: '500',
  },
  registerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
    flexWrap: 'wrap',
  },
  registerPrompt: {
    fontSize: 14,
    color: COLORS.body,
  },
  registerLink: {
    fontSize: 14,
    color: COLORS.link,
    fontWeight: '600',
  },
});
