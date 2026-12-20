import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ProfileAvatarRing } from '@/components/profile/ProfileAvatarRing';
import { ProfilePictureViewerModal } from '@/components/profile/ProfilePictureViewerModal';
import { avatarDisplayUrl } from '@/components/request/RequesterAvatar';
import { Text } from '@/components/Text';

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

export type ProfileSummaryCardProps = {
  fullName: string;
  email: string;
  /** Email verified — shows amber hint when false */
  emailVerified: boolean;
  /** Govt ID / NIN verification — green “Verified” badge only when true */
  govIdVerified: boolean;
  roleLabel: string;
  avatarColor: string;
  avatarUrl?: string | null;
  initials: string;
  /** Hide photo / use neutral avatar (anonymous mode) */
  maskAvatar?: boolean;
  /** Total amount donated (₦) */
  given?: number;
  /** Number of distinct people (request owners) you have donated to */
  helped?: number;
  /** Number of help requests posted */
  requests?: number;
  isLoading?: boolean;
  /** Tap avatar photo to open full-screen preview */
  previewPhoto?: boolean;
  /** My Profile: tap the circle to change the photo. Shows a camera badge. */
  onEditPhoto?: () => void;
  photoBusy?: boolean;
};

export function ProfileSummaryCard({
  fullName,
  email,
  emailVerified,
  govIdVerified,
  roleLabel,
  avatarColor,
  avatarUrl,
  initials,
  maskAvatar = false,
  given = 0,
  helped = 0,
  requests = 0,
  isLoading = false,
  previewPhoto = true,
  onEditPhoto,
  photoBusy = false,
}: ProfileSummaryCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const displayUrl = avatarDisplayUrl(avatarUrl);
  const canShowImage = !maskAvatar && Boolean(displayUrl) && !imageFailed;
  const canPreview = previewPhoto && canShowImage && !onEditPhoto;

  const avatarBody = (
    <View style={styles.avatarWrap}>
      <ProfileAvatarRing imageSize={72} style={styles.avatarRing}>
        <View
          style={[
            styles.avatar,
            { backgroundColor: maskAvatar ? '#9CA3AF' : avatarColor },
          ]}
        >
          {canShowImage ? (
            <Image
              source={{ uri: displayUrl! }}
              style={styles.avatarImage}
              contentFit="cover"
              onError={() => setImageFailed(true)}
            />
          ) : isLoading && !fullName ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.avatarText}>{maskAvatar ? '?' : initials}</Text>
          )}
        </View>
      </ProfileAvatarRing>
      {onEditPhoto ? (
        <View style={styles.cameraBadge} pointerEvents="none">
          {photoBusy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="camera" size={14} color="#FFFFFF" />
          )}
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      <View style={styles.card}>
      <View style={styles.topRow}>
        {onEditPhoto ? (
          <Pressable
            onPress={onEditPhoto}
            disabled={photoBusy}
            accessibilityRole="button"
            accessibilityLabel="Change profile picture"
            style={({ pressed }) => [pressed && !photoBusy && styles.avatarPressed]}
          >
            {avatarBody}
          </Pressable>
        ) : canPreview ? (
          <Pressable
            onPress={() => setPreviewOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={
              fullName ? `View ${fullName}'s profile photo` : 'View profile photo'
            }
            style={({ pressed }) => [pressed && styles.avatarPressed]}
          >
            {avatarBody}
          </Pressable>
        ) : (
          avatarBody
        )}
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={2}>
              {isLoading && !fullName ? 'Loading…' : fullName}
            </Text>
            {!isLoading && fullName && !maskAvatar ? <View style={styles.onlineDot} /> : null}
            <View style={styles.roleBadge}>
              <Ionicons name="heart" size={12} color="#FFFFFF" />
              <Text style={styles.roleText}>{roleLabel}</Text>
            </View>
          </View>
          {email ? (
            <Text style={styles.email} numberOfLines={1}>
              {isLoading ? '…' : email}
            </Text>
          ) : null}
          {govIdVerified ? (
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark" size={12} color="#FFFFFF" />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : null}
          {!emailVerified && !isLoading && email ? (
            <Text style={styles.unverifiedHint}>Email not verified</Text>
          ) : null}
        </View>
      </View>
      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, styles.statGiven]} numberOfLines={1} adjustsFontSizeToFit>
            {formatNaira(given)}
          </Text>
          <Text style={styles.statLabel}>Given</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, styles.statHelped]}>{helped}</Text>
          <Text style={styles.statLabel}>Helped</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{requests}</Text>
          <Text style={styles.statLabel}>Requests</Text>
        </View>
      </View>
      </View>

      <ProfilePictureViewerModal
        visible={previewOpen}
        imageUrl={canPreview ? displayUrl : null}
        title={fullName}
        onClose={() => setPreviewOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    marginBottom: 20,
  },
  avatarRing: {
    marginRight: 0,
  },
  avatarWrap: {
    marginRight: 16,
    position: 'relative',
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2E8BEA',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  avatarPressed: {
    opacity: 0.88,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  name: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1F2937',
    flexShrink: 1,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2E8BEA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 4,
  },
  roleText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  email: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 8,
  },
  unverifiedHint: {
    fontSize: 12,
    color: '#D97706',
    fontWeight: '500',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#22C55E',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 4,
  },
  verifiedText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 16,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 4,
  },
  statGiven: {
    color: '#2E8BEA',
  },
  statHelped: {
    color: '#059669',
  },
  statLabel: {
    fontSize: 12,
    color: '#6B7280',
  },
});
