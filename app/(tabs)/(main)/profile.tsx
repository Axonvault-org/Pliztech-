import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { AppHeaderTitleRow } from '@/components/layout/AppHeaderTitleRow';
import { KycVerificationBanner } from '@/components/profile/KycVerificationBanner';
import { ProfileCompletionBanner } from '@/components/profile/ProfileCompletionBanner';
import { ProfilePhotoActionsModal } from '@/components/profile/ProfilePhotoActionsModal';
import { ProfileRow } from '@/components/profile/ProfileRow';
import { ProfileSection } from '@/components/profile/ProfileSection';
import { ProfileSummaryCard } from '@/components/profile/ProfileSummaryCard';
import { Screen } from '@/components/Screen';
import {
  avatarColorFromSeed,
  displayMemberRoleLabel,
  displayProfileHeader,
  initialsFromDisplayName,
  isDocumentVerified,
  useCurrentUser,
} from '@/contexts/CurrentUserContext';
import { needsProfileCompletion } from '@/lib/user/request-readiness';
import { updateProfile } from '@/lib/api/profile';
import { removeProfilePicture, uploadProfilePicture } from '@/lib/api/profile-picture';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { getAccessToken } from '@/lib/auth/access-token';
import {
  withUnauthorizedRecovery,
} from '@/lib/auth/session-expired';
import { queryKeys } from '@/lib/query/query-keys';
import { useProfilePictureQuery } from '@/hooks/queries/useHomeQueries';

function mimeFromUri(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic')) return 'image/heic';
  return 'image/jpeg';
}

export default function ProfileScreen() {
  const appVersion = Constants.expoConfig?.version ?? '—';
  const { user, isLoading, refreshUser, signOut } = useCurrentUser();
  const queryClient = useQueryClient();
  const anonToggleLock = useRef(false);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const profilePictureQuery = useProfilePictureQuery(signOut);

  const [anonymousMode, setAnonymousMode] = useState(false);
  const profilePicture = profilePictureQuery.data ?? null;

  useEffect(() => {
    setAnonymousMode(user?.profile?.isAnonymous ?? false);
  }, [user?.profile?.isAnonymous]);

  const header = displayProfileHeader(user);
  const fullName = header.name;
  const email = header.email;
  const roleLabel = displayMemberRoleLabel(user);
  const seed = user?.username ?? user?.email ?? '';
  const avatarColor = seed ? avatarColorFromSeed(seed) : '#2E8BEA';
  const avatarUrl = profilePicture?.displayUrl ?? user?.avatar?.displayUrl ?? null;
  const initials = header.initials || (fullName ? initialsFromDisplayName(fullName) : '?');
  const showCardLoading = isLoading && !user;

  const stats = user?.stats;
  const givenNaira = Math.round(Number(stats?.totalDonated) || 0);
  const peopleHelped = stats?.peopleHelped ?? 0;
  const requestsCount = stats?.requestsCount ?? 0;
  const canRemovePhoto =
    profilePicture?.avatarType === 'photo' || profilePicture?.avatarType === 'library';

  const refreshPhoto = useCallback(async () => {
    await Promise.all([
      refreshUser(),
      queryClient.invalidateQueries({ queryKey: queryKeys.profilePicture }),
    ]);
  }, [queryClient, refreshUser]);

  const uploadPhoto = useCallback(async () => {
    if (photoBusy) return;
    setPhotoMenuOpen(false);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to upload a profile picture.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    setPhotoBusy(true);
    try {
      await withUnauthorizedRecovery(signOut, (token) =>
        uploadProfilePicture(token, {
          uri: asset.uri,
          name: asset.fileName ?? `avatar-${Date.now()}.jpg`,
          type: asset.mimeType ?? mimeFromUri(asset.uri),
        })
      );
      await refreshPhoto();
    } catch (e) {
      Alert.alert('Could not upload', formatPlizApiErrorForUser(e));
    } finally {
      setPhotoBusy(false);
    }
  }, [photoBusy, refreshPhoto, signOut]);

  const removePhoto = useCallback(async () => {
    if (photoBusy) return;
    setPhotoBusy(true);
    try {
      await withUnauthorizedRecovery(signOut, (token) => removeProfilePicture(token));
      await refreshPhoto();
      setPhotoMenuOpen(false);
    } catch (e) {
      Alert.alert('Could not remove photo', formatPlizApiErrorForUser(e));
    } finally {
      setPhotoBusy(false);
    }
  }, [photoBusy, refreshPhoto, signOut]);

  return (
    <Screen backgroundColor="#F9FAFB" scrollable>
      <AppHeaderTitleRow title="My Profile" backIconColor="#9CA3AF" />

      <View style={styles.content}>
               <ProfileSummaryCard
          fullName={fullName}
          email={email}
          emailVerified={user?.isEmailVerified ?? false}
          govIdVerified={isDocumentVerified(user)}
          roleLabel={roleLabel}
          avatarColor={avatarColor}
          avatarUrl={avatarUrl}
          initials={initials}
          maskAvatar={header.maskAvatar}
          given={givenNaira}
          helped={peopleHelped}
          requests={requestsCount}
          isLoading={showCardLoading}
          previewPhoto={false}
          onEditPhoto={() => setPhotoMenuOpen(true)}
          photoBusy={photoBusy}
        />

        {user && needsProfileCompletion(user) ? (
          <ProfileCompletionBanner
            onPress={() => router.push('/(auth)/signup-profile' as import('expo-router').Href)}
          />
        ) : null}

        {user && !needsProfileCompletion(user) && !isDocumentVerified(user) ? (
          <KycVerificationBanner onPress={() => router.push('/(tabs)/kyc-verification')} />
        ) : null}

        <ProfileSection title="User info">
          <ProfileRow
            icon="person-outline"
            title="Personal Information"
            subtitle="Edit your name, email, phone & change location"
            onPress={() => router.push('/(tabs)/personal-info')}
          />
          <ProfileRow
            icon="wallet-outline"
            title="Withdraw Funds"
            subtitle="Cash out when funded or after a request ends"
            onPress={() => router.push('/(tabs)/withdraw-funds')}
          />
          <ProfileRow
            icon="receipt-outline"
            title="Withdrawal History"
            subtitle="View past payouts and their status"
            onPress={() => router.push('/(tabs)/withdrawal-history')}
            isLast
          />
        </ProfileSection>

        <ProfileSection title="Settings">
          <ProfileRow
            icon="sync-outline"
            title="Anonymous Mode"
            subtitle="Hides your name, photo, and contact on your profile"
            showArrow={false}
            showToggle
            toggleValue={anonymousMode}
            onToggleChange={(next) => {
              if (anonToggleLock.current) return;
              const previous = anonymousMode;
              setAnonymousMode(next);
              anonToggleLock.current = true;
              void (async () => {
                try {
                  const token = await getAccessToken();
                  if (!token) {
                    setAnonymousMode(previous);
                    Alert.alert('Sign in required', 'Please log in again to update privacy.');
                    return;
                  }
                  await updateProfile(token, { isAnonymous: next });
                  await refreshUser();
                } catch {
                  setAnonymousMode(previous);
                  Alert.alert(
                    'Could not update',
                    'We could not update anonymous mode. Check your connection and try again.'
                  );
                } finally {
                  anonToggleLock.current = false;
                }
              })();
            }}
          />
          <ProfileRow
            icon="lock-closed-outline"
            title="Security"
            subtitle="Password & authentication"
            onPress={() => router.push('/(tabs)/security-settings')}
          />
          <ProfileRow
            icon="settings-outline"
            title="Account Settings"
            subtitle="Preferences"
            onPress={() => router.push('/(tabs)/account-settings')}
            isLast
          />
        </ProfileSection>

        <ProfileSection title="Support">
          <ProfileRow
            icon="help-circle-outline"
            title="Help Center"
            subtitle="FAQ and support"
            onPress={() => router.push('/(tabs)/support' as import('expo-router').Href)}
          />
          <ProfileRow
            icon="document-text-outline"
            title="Terms & Privacy"
            subtitle="Terms and Conditions and Privacy Policy"
            onPress={() => router.push('/(tabs)/legal' as import('expo-router').Href)}
            isLast
          />
        </ProfileSection>

        <Pressable
          style={({ pressed }) => [styles.logoutButton, pressed && styles.pressed]}
          onPress={() => router.push('/(tabs)/logout' as import('expo-router').Href)}
          accessibilityRole="button"
          accessibilityLabel="Log out"
        >
          <Ionicons name="log-out-outline" size={22} color="#DC2626" />
          <Text style={styles.logoutText}>Log Out</Text>
          <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
        </Pressable>

        <Text style={styles.version}>Plz v{appVersion}</Text>
      </View>
      <ProfilePhotoActionsModal
        visible={photoMenuOpen}
        canRemove={canRemovePhoto}
        busy={photoBusy}
        onUpload={() => void uploadPhoto()}
        onRemove={() => void removePhoto()}
        onClose={() => {
          if (!photoBusy) setPhotoMenuOpen(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 32,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  pressed: {
    opacity: 0.8,
  },
  logoutText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#DC2626',
    marginLeft: 12,
  },
  version: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
  },
});
