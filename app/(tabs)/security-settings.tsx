import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ActivityIndicator, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { Text } from '@/components/Text';

import { AppHeaderTitleRow } from '@/components/layout/AppHeaderTitleRow';
import { Screen } from '@/components/Screen';
import { getActiveSessions, logoutOtherSessions, type ActiveSession } from '@/lib/api/sessions';
import { getTransactionPinStatus } from '@/lib/api/transaction-pin';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { getAccessToken, getRefreshToken } from '@/lib/auth/access-token';
import { deviceModelName } from '@/lib/device/model-name';
import {
  disableBiometricLogin,
  enableBiometricLogin,
  getBiometricAvailability,
  isBiometricLoginEnabled,
  syncBiometricRefreshToken,
} from '@/lib/auth/biometric';
import { withUnauthorizedRecovery } from '@/lib/auth/session-expired';
import { useCurrentUser } from '@/contexts/CurrentUserContext';

const ACCENT_BLUE = '#2E8BEA';
const SECURITY_GREEN = '#22C55E';
const WARNING_ORANGE = '#F59E0B';
const BORDER_GRAY = '#E5E7EB';
const ICON_BG = '#DBEAFE';
const SECTION_TITLE = '#6B7280';

function SecuritySection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function SecurityRow({
  icon,
  title,
  subtitle,
  onPress,
  showToggle,
  toggleValue,
  onToggleChange,
  badge,
  disabled,
  iconBgColor,
  isLast,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  showToggle?: boolean;
  toggleValue?: boolean;
  onToggleChange?: (value: boolean) => void;
  badge?: string;
  disabled?: boolean;
  iconBgColor?: string;
  isLast?: boolean;
}) {
  const content = (
    <>
      <View style={[styles.rowIcon, { backgroundColor: iconBgColor ?? ICON_BG }]}>
        <Ionicons name={icon} size={20} color="#FFFFFF" />
      </View>
      <View style={styles.rowText}>
        <View style={styles.rowTitleLine}>
          <Text style={styles.rowTitle}>{title}</Text>
          {badge ? (
            <View
              style={
                badge === 'Current' || badge === 'Enabled'
                  ? styles.currentBadge
                  : styles.comingSoonBadge
              }
            >
              <Text
                style={
                  badge === 'Current' || badge === 'Enabled'
                    ? styles.currentBadgeText
                    : styles.comingSoonBadgeText
                }
              >
                {badge}
              </Text>
            </View>
          ) : null}
        </View>
        {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
      </View>
      {showToggle ? (
        <Switch
          value={toggleValue}
          onValueChange={onToggleChange}
          disabled={disabled}
          trackColor={{ false: '#94A3B8', true: ACCENT_BLUE }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#94A3B8"
        />
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
      ) : null}
    </>
  );

  const rowStyle = [styles.row, isLast && styles.rowLast];

  if (onPress && !showToggle && !disabled) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={rowStyle}>{content}</View>;
}

function SecurityTipsBanner() {
  const tips = [
    'Never share your password or PIN with anyone',
    'Plz will never ask for your password via email',
    'Enable 2FA for extra protection',
  ];
  return (
    <View style={styles.tipsBanner}>
      <Ionicons name="warning" size={24} color={WARNING_ORANGE} style={styles.tipsIcon} />
      <View style={styles.tipsList}>
        {tips.map((tip, i) => (
          <Text key={i} style={styles.tipItem}>
            • {tip}
          </Text>
        ))}
      </View>
    </View>
  );
}

const GENERIC_DEVICES = new Set(['mobile', 'tablet', 'desktop', 'unknown']);

function namedDevice(value: string | null | undefined): string | null {
  const name = value?.trim() ?? '';
  if (!name || GENERIC_DEVICES.has(name.toLowerCase())) return null;
  return name;
}

function sessionTitle(session: ActiveSession): string {
  const stored = namedDevice(session.device);
  if (session.isCurrent) return stored || deviceModelName() || 'This device';
  if (stored) return stored;
  const os = session.os && session.os !== 'Unknown' ? session.os : '';
  const device = session.device && session.device !== 'Unknown' ? session.device : '';
  const browser = session.browser && session.browser !== 'Unknown' ? session.browser : '';
  if (device === 'Mobile' || device === 'Tablet') {
    return [os || device, browser].filter(Boolean).join(' · ') || 'Other device';
  }
  return [browser, os].filter(Boolean).join(' on ') || 'Other device';
}

function sessionPlace(session: ActiveSession): string {
  const city = session.city?.trim();
  const country = session.country?.trim();
  if (city && country) return `${city}, ${country}`;
  if (country) return country;
  if (city) return city;
  return 'Location unavailable';
}

function sessionWhen(lastActive: string): string {
  const then = Date.parse(lastActive);
  if (!Number.isFinite(then)) return 'Active';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 2) return 'Active now';
  if (minutes < 60) return `Active ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Active ${hours}h ago`;
  const days = Math.round(hours / 24);
  return `Active ${days}d ago`;
}

function sessionIcon(session: ActiveSession): keyof typeof Ionicons.glyphMap {
  const name = `${session.device ?? ''}`.toLowerCase();
  if (session.device === 'Tablet' || name.includes('ipad') || name.includes('tablet')) {
    return 'tablet-portrait-outline';
  }
  if (
    session.os === 'iOS' ||
    session.os === 'Android' ||
    session.device === 'Mobile' ||
    name.includes('iphone') ||
    name.includes('pixel') ||
    name.includes('galaxy')
  ) {
    return 'phone-portrait-outline';
  }
  return 'laptop-outline';
}

export default function SecuritySettingsScreen() {
  const { signOut } = useCurrentUser();
  const [loggingOutOthers, setLoggingOutOthers] = useState(false);
  const [hasTransactionPin, setHasTransactionPin] = useState(false);
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [biometricOn, setBiometricOn] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('biometrics');

  const loadSessions = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setSessions([]);
      setSessionsLoading(false);
      return;
    }
    try {
      const list = await withUnauthorizedRecovery(signOut, (nextToken) =>
        getActiveSessions(nextToken)
      );
      const current = list.filter((session) => session.isCurrent);
      const others = list.filter((session) => !session.isCurrent);
      setSessions([...current, ...others]);
      setSessionsError(null);
    } catch (e) {
      setSessionsError(formatPlizApiErrorForUser(e));
    } finally {
      setSessionsLoading(false);
    }
  }, [signOut]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const token = await getAccessToken();
        if (Platform.OS !== 'web') {
          const [enabled, availability] = await Promise.all([
            isBiometricLoginEnabled(),
            getBiometricAvailability(),
          ]);
          setBiometricOn(enabled);
          setBiometricAvailable(availability.available);
          setBiometricLabel(availability.label);
        }
        if (!token) return;
        try {
          const status = await getTransactionPinStatus(token);
          setHasTransactionPin(status.hasPin);
        } catch {
          setHasTransactionPin(false);
        }
      })();
      setSessionsLoading(true);
      void loadSessions();
    }, [loadSessions])
  );

  const handleBiometricToggle = (next: boolean) => {
    setBiometricOn(next);
    void (async () => {
      if (next) {
        const result = await enableBiometricLogin();
        if (!result.ok) {
          setBiometricOn(false);
          if (result.message) Alert.alert('Biometric login', result.message);
          return;
        }
        const refreshToken = await getRefreshToken();
        if (refreshToken) await syncBiometricRefreshToken(refreshToken);
        setBiometricOn(true);
        return;
      }
      await disableBiometricLogin();
      setBiometricOn(false);
    })();
  };

  const handleChangePassword = () => {
    router.push('/(tabs)/change-password');
  };

  const handleLogoutOthers = () => {
    if (loggingOutOthers) return;
    Alert.alert(
      'Log out other devices?',
      'This keeps you signed in here and ends active sessions on your other devices.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log out',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setLoggingOutOthers(true);
              try {
                const result = await withUnauthorizedRecovery(signOut, (token) =>
                  logoutOtherSessions(token)
                );
                Alert.alert(
                  'Other devices logged out',
                  result.sessionsLoggedOut > 0
                    ? `${result.sessionsLoggedOut} session${
                        result.sessionsLoggedOut === 1 ? '' : 's'
                      } ended.`
                    : 'No other active sessions were found.'
                );
                await loadSessions();
              } catch (e) {
                Alert.alert('Could not log out devices', formatPlizApiErrorForUser(e));
              } finally {
                setLoggingOutOthers(false);
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <Screen backgroundColor="#F9FAFB" scrollable>
      <AppHeaderTitleRow title="Security Settings" />

      <SecuritySection title="Password & Authentication">
        <SecurityRow
          icon="lock-closed"
          title="Change Password"
          subtitle="Update your account password"
          onPress={handleChangePassword}
          isLast={false}
        />
        <SecurityRow
          icon="phone-portrait"
          title="Two-Factor Authentication"
          subtitle="Add extra security to your account"
          badge="Coming soon"
          showToggle
          toggleValue={false}
          onToggleChange={undefined}
          disabled
          isLast={Platform.OS === 'web'}
        />
        {Platform.OS === 'web' ? null : (
          <SecurityRow
            icon="finger-print"
            title="Biometric Login"
            subtitle={
              biometricAvailable
                ? `Use ${biometricLabel} to unlock the app`
                : 'Set up fingerprint or face unlock on this phone'
            }
            showToggle
            toggleValue={biometricOn}
            onToggleChange={handleBiometricToggle}
            disabled={!biometricAvailable && !biometricOn}
            isLast
          />
        )}
      </SecuritySection>

      <SecuritySection title="Transaction Security">
        <SecurityRow
          icon="key"
          title="Transaction PIN"
          subtitle={
            hasTransactionPin
              ? 'Change your transaction PIN'
              : 'Set a 4-digit PIN for payments and withdrawals'
          }
          badge={hasTransactionPin ? 'Enabled' : undefined}
          onPress={() => router.push('/(tabs)/transaction-pin' as never)}
          isLast
        />
      </SecuritySection>

      <SecuritySection title="Active Sessions">
        {sessionsLoading && sessions.length === 0 ? (
          <View style={styles.sessionsStatus}>
            <ActivityIndicator color={ACCENT_BLUE} />
          </View>
        ) : sessionsError && sessions.length === 0 ? (
          <Text style={styles.sessionsStatusText}>{sessionsError}</Text>
        ) : (
          sessions.map((session) => (
            <SecurityRow
              key={session.id}
              icon={sessionIcon(session)}
              title={sessionTitle(session)}
              subtitle={`${sessionPlace(session)} • ${sessionWhen(session.lastActive)}`}
              badge={session.isCurrent ? 'Current' : undefined}
              iconBgColor={session.isCurrent ? SECURITY_GREEN : ICON_BG}
              isLast={false}
            />
          ))
        )}
        <Pressable
          style={({ pressed }) => [
            styles.logoutLink,
            pressed && !loggingOutOthers && styles.pressed,
            loggingOutOthers && styles.logoutLinkDisabled,
          ]}
          onPress={handleLogoutOthers}
          disabled={loggingOutOthers}
          accessibilityRole="button"
          accessibilityLabel="Log out of all other devices"
        >
          <View style={styles.logoutLinkRow}>
            <Text style={styles.logoutLinkText}>
              {loggingOutOthers ? 'Logging out other devices...' : 'Log out of all other devices'}
            </Text>
            <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
          </View>
        </Pressable>
      </SecuritySection>

      <SecurityTipsBanner />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: SECTION_TITLE,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: BORDER_GRAY,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  pressed: {
    opacity: 0.7,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  rowSubtitle: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
  },
  currentBadge: {
    borderRadius: 999,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  currentBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  comingSoonBadge: {
    borderRadius: 999,
    backgroundColor: '#EEF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  comingSoonBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: ACCENT_BLUE,
  },
  logoutLink: {
    paddingVertical: 14,
  },
  sessionsStatus: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  sessionsStatusText: {
    paddingVertical: 16,
    paddingHorizontal: 4,
    fontSize: 13,
    color: '#6B7280',
  },
  logoutLinkDisabled: {
    opacity: 0.88,
  },
  logoutLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  logoutLinkText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#DC2626',
  },
  tipsBanner: {
    flexDirection: 'row',
    backgroundColor: '#FEF3C7',
    borderRadius: 16,
    padding: 16,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  tipsIcon: {
    marginRight: 12,
  },
  tipsList: {
    flex: 1,
  },
  tipItem: {
    fontSize: 14,
    color: '#B45309',
    marginBottom: 4,
    lineHeight: 20,
  },
});
