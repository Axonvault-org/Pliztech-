import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { ProgressBar } from '@/components/ProgressBar';
import { BegEvidenceButton } from '@/components/evidence/BegEvidenceButton';
import { BegCardDonateButton } from '@/components/request/BegCardDonateButton';
import { RequestCardReactionButton } from '@/components/request/RequestCardReactionButton';
import { RequestCommentsSheet } from '@/components/request/RequestCommentsSheet';
import { canUserShareRequest, shareRequestLink } from '@/lib/beg/request-share';
import type { RequestCardSafetyProps } from '@/components/request/request-card-safety';
import { ProfileAvatarRing } from '@/components/profile/ProfileAvatarRing';
import { RequesterAvatar } from '@/components/request/RequesterAvatar';
import { IdentityVerifiedBadge } from '@/components/safety/IdentityVerifiedBadge';
import { useCurrentUser } from '@/contexts/CurrentUserContext';

const NAVY = '#0F172A';
const BLUE = '#2B8AEB';
const MUTED = '#64748B';
const AMOUNT = '#1E293B';

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

function cardInitials(name: string, fallback: string): string {
  if (name.trim().toLowerCase() === 'anonymous') return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  const word = parts[0] ?? fallback;
  return word.slice(0, 2).toUpperCase() || '?';
}

export type FeedRequestCardProps = {
  id: string;
  name: string;
  initial: string;
  avatarColor: string;
  avatarUrl?: string | null;
  categoryLabel?: string;
  text: string;
  excerpt?: string;
  raised: number;
  goal: number;
  percent: number;
  evidenceCount?: number;
  reactionCount?: number;
  commentCount?: number;
  ownerUserId?: string;
  canDonate?: boolean;
  badge?: string;
  ownerKycVerified?: boolean;
  approved?: boolean;
  begStatus?: string;
  allowReshare?: boolean;
  safetyMenu?: RequestCardSafetyProps;
  onOpen?: () => void;
};

export function FeedRequestCard({
  id,
  name,
  initial,
  avatarColor,
  avatarUrl,
  categoryLabel,
  text,
  excerpt,
  raised,
  goal,
  percent,
  evidenceCount,
  reactionCount = 0,
  commentCount = 0,
  ownerUserId,
  canDonate,
  ownerKycVerified,
  approved = true,
  begStatus,
  allowReshare = true,
  onOpen,
}: FeedRequestCardProps) {
  const { user, signOut } = useCurrentUser();
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const href = { pathname: '/(tabs)/request/[id]' as const, params: { id } };
  const isAnonymous = name.toLowerCase() === 'anonymous';
  const isOwner = Boolean(user?.id && ownerUserId && user.id === ownerUserId);
  const viewerCanShare = canUserShareRequest({
    isOwner,
    approved,
    status: begStatus,
    allowReshare,
  });
  const showActionButton = isOwner || Boolean(canDonate);
  const showEvidence = Boolean(evidenceCount && evidenceCount > 0);

  const openRequest = () => {
    onOpen?.();
    router.push(href);
  };

  const shareRequest = () => {
    void shareRequestLink(text.trim() || 'Request', id);
  };

  const story = excerpt?.trim() ?? '';
  const headline = text.trim();
  const showTitle = Boolean(headline) && headline !== story;
  const body = story || headline;

  return (
    <>
    <Pressable
      onPress={() => {
        if (reactionPickerOpen) {
          setReactionPickerOpen(false);
          return;
        }
        openRequest();
      }}
      accessibilityRole="button"
      accessibilityLabel={`Request by ${name}: ${headline}`}
      style={({ pressed }) => [
        styles.card,
        reactionPickerOpen && styles.cardPickerOpen,
        pressed && styles.cardPressed,
      ]}
    >
      {reactionPickerOpen ? (
        <Pressable
          style={styles.pickerDismiss}
          onPress={() => setReactionPickerOpen(false)}
          accessibilityLabel="Close reactions"
        />
      ) : null}
      <View style={styles.header}>
        <ProfileAvatarRing imageSize={38}>
          <RequesterAvatar
            size={38}
            initial={cardInitials(name, initial)}
            avatarColor={avatarColor}
            avatarUrl={avatarUrl}
            maskAvatar={isAnonymous}
            previewPhoto
            previewLabel={name}
          />
        </ProfileAvatarRing>
        <View style={styles.headerMain}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
          </View>
          {ownerKycVerified || categoryLabel ? (
            <View style={styles.badgeRow}>
              {ownerKycVerified ? <IdentityVerifiedBadge /> : null}
              {categoryLabel ? (
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryText} numberOfLines={1}>
                    {categoryLabel}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        <View style={styles.headerActions}>
          {showActionButton ? (
            <BegCardDonateButton
              begId={id}
              recipientName={name}
              variant={isOwner ? 'view' : 'donate'}
            />
          ) : null}
        </View>
      </View>

      <View>
        {showTitle ? (
          <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
            {headline}
          </Text>
        ) : null}
        {body ? (
          <Text
            style={[styles.excerpt, showTitle && styles.excerptAfterTitle]}
            numberOfLines={showTitle ? 2 : 3}
            ellipsizeMode="tail"
          >
            {body}
          </Text>
        ) : null}
      </View>

      <ProgressBar
        percent={percent}
        height={6}
        trackColor="#EBEDF0"
        fillColor={BLUE}
      />
      <View style={styles.progressMeta}>
        <Text style={styles.percent}>{percent}%</Text>
        <Text style={styles.amount}>
          {formatNaira(raised)} of {formatNaira(goal)}
        </Text>
      </View>

      <View style={[styles.actionRow, reactionPickerOpen && styles.actionRowRaised]}>
        <View style={styles.actionLeft}>
          <RequestCardReactionButton
            begId={id}
            reactionCount={reactionCount}
            signOut={signOut}
            pickerOpen={reactionPickerOpen}
            onPickerOpenChange={setReactionPickerOpen}
          />
          <Pressable
            style={styles.iconAction}
            onPress={() => setCommentsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${commentCount} comments`}
          >
            <Ionicons name="chatbubble-outline" size={18} color={NAVY} />
            <Text style={styles.actionCount}>{commentCount}</Text>
          </Pressable>
          {viewerCanShare ? (
            <Pressable
              style={styles.iconAction}
              onPress={shareRequest}
              accessibilityRole="button"
              accessibilityLabel="Share this request"
            >
              <Ionicons name="share-outline" size={18} color={NAVY} />
            </Pressable>
          ) : null}
        </View>
        {showEvidence ? (
          <BegEvidenceButton begId={id} evidenceCount={evidenceCount} compact />
        ) : null}
      </View>
    </Pressable>
    <RequestCommentsSheet
      visible={commentsOpen}
      begId={id}
      approved={approved}
      commentCount={commentCount}
      onClose={() => setCommentsOpen(false)}
    />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 13,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    backgroundColor: '#FFFFFF',
    padding: 14,
    gap: 12,
    overflow: 'visible',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  cardPressed: {
    opacity: 0.94,
  },
  cardPickerOpen: {
    zIndex: 4,
    elevation: 8,
  },
  pickerDismiss: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerMain: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  name: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: NAVY,
  },
  categoryPill: {
    flexShrink: 1,
    height: 19,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: '#F1F3F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
    color: MUTED,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: NAVY,
  },
  excerpt: {
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
  },
  excerptAfterTitle: {
    marginTop: 4,
  },
  progressMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: -4,
  },
  percent: {
    fontSize: 12,
    fontWeight: '700',
    color: BLUE,
  },
  amount: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
    color: AMOUNT,
    textAlign: 'right',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E8EE',
    paddingTop: 10,
    overflow: 'visible',
    zIndex: 3,
  },
  actionRowRaised: {
    zIndex: 5,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    flexShrink: 1,
  },
  iconAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionCount: {
    fontSize: 12,
    fontWeight: '600',
    color: AMOUNT,
  },
});
