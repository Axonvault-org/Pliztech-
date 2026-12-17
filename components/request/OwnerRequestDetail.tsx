import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import CancelIcon from '@/assets/icons/owner-request/cancel.svg';
import ChevronIcon from '@/assets/icons/owner-request/chevron.svg';
import CommentIcon from '@/assets/icons/owner-request/comment.svg';
import DonorsIcon from '@/assets/icons/owner-request/donors.svg';
import FulfilledIcon from '@/assets/icons/owner-request/fulfilled.svg';
import HistoryApprovedIcon from '@/assets/icons/owner-request/history-approved.svg';
import HistoryCreatedIcon from '@/assets/icons/owner-request/history-created.svg';
import HistoryDonationIcon from '@/assets/icons/owner-request/history-donation.svg';
import LockIcon from '@/assets/icons/owner-request/lock.svg';
import LockOpenIcon from '@/assets/icons/owner-request/lock-open.svg';
import AnonymousIcon from '@/assets/icons/owner-request/anonymous.svg';
import PhotoIcon from '@/assets/icons/owner-request/photo.svg';
import SeeAllIcon from '@/assets/icons/owner-request/see-all.svg';
import ShareIcon from '@/assets/icons/owner-request/share.svg';
import TestimonyIcon from '@/assets/icons/owner-request/testimony.svg';
import ViewIcon from '@/assets/icons/owner-request/view.svg';
import WalletIcon from '@/assets/icons/owner-request/wallet.svg';
import { RequestCommentsThread } from '@/components/request/RequestCommentsThread';
import { RequestUpdatesThread } from '@/components/request/RequestUpdatesThread';
import { Text } from '@/components/Text';
import { avatarColorFromSeed } from '@/contexts/CurrentUserContext';
import { formatBegCreatedTimeAgo, setOwnBegReshare } from '@/lib/api/beg';
import type { BegDonationApiItem } from '@/lib/api/donations';
import type { BegEvidenceItem } from '@/lib/api/evidence';
import type { ReactionsPayload } from '@/lib/api/reactions';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { getAccessTokenOrTryRefresh } from '@/lib/auth/session-expired';
import { requestReactionChoices } from '@/lib/beg/request-reactions';
import type { RequestDetail } from '@/lib/types/requests';

const NAVY = '#0F172A';
const BLUE = '#2B8AEB';
const MUTED = '#64748B';
const LINE = '#E5E8EE';

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

function historyStamp(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

function donorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return (parts[0] ?? '?').slice(0, 2).toUpperCase();
}

type OwnerRequestDetailProps = {
  request: RequestDetail;
  categoryIcon: keyof typeof Ionicons.glyphMap;
  currentUserId?: string | null;
  reactions: ReactionsPayload | null;
  reactionBusy: string | null;
  onToggleReaction: (emoji: string) => void;
  onShare: () => void;
  canShare: boolean;
  canEdit: boolean;
  canCancel: boolean;
  canToggleReshare: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onReshareChanged: (enabled: boolean) => void;
  onFulfill: () => void;
  moderationMessage: string | null;
  moderationTone: 'pending' | 'rejected' | 'flagged' | null;
  evidence: BegEvidenceItem[];
  evidenceLoading: boolean;
  evidenceUploading: boolean;
  onAddEvidence: () => void;
  onViewEvidence: (index: number) => void;
  onDeleteEvidence: (item: BegEvidenceItem) => void;
  onToggleEvidenceSensitivity: (item: BegEvidenceItem, next: boolean) => void;
  donations: BegDonationApiItem[];
  donorTotal: number;
  donorsLoading: boolean;
};

export function OwnerRequestDetail({
  request,
  categoryIcon,
  currentUserId,
  reactions,
  reactionBusy,
  onToggleReaction,
  onShare,
  canShare,
  canEdit,
  canCancel,
  canToggleReshare,
  onEdit,
  onCancel,
  onReshareChanged,
  onFulfill,
  moderationMessage,
  moderationTone,
  evidence,
  evidenceLoading,
  evidenceUploading,
  onAddEvidence,
  onViewEvidence,
  onDeleteEvidence,
  onToggleEvidenceSensitivity,
  donations,
  donorTotal,
  donorsLoading,
}: OwnerRequestDetailProps) {
  const [commentCount, setCommentCount] = useState(0);
  const [lastUpdateAt, setLastUpdateAt] = useState<string | null>(null);
  const [updateComposerOpen, setUpdateComposerOpen] = useState(false);
  const [showAllDonors, setShowAllDonors] = useState(false);
  const [reshareOn, setReshareOn] = useState(request.allowReshare !== false);
  const resharePending = useRef<boolean | null>(null);
  const withdrawn = request.isWithdrawn === true || request.begStatus === 'withdrawn';
  const expired =
    !withdrawn &&
    request.begStatus !== 'funded' &&
    (request.begStatus === 'expired' || request.timeRemaining === 'Expired');
  const fulfilledEarly = request.begStatus === 'fulfilled';
  const closed =
    request.begStatus === 'funded' ||
    fulfilledEarly ||
    request.begStatus === 'cancelled' ||
    request.begStatus === 'rejected' ||
    withdrawn;
  const live =
    request.approved === true &&
    !closed &&
    !expired &&
    request.begStatus !== 'flagged';
  const status = live
    ? { label: 'Active', bg: '#EAF3FE', color: BLUE }
    : request.begStatus === 'funded' || fulfilledEarly
      ? { label: fulfilledEarly ? 'Fulfilled' : 'Funded', bg: '#D6F5E5', color: '#0B6B45' }
      : withdrawn
        ? { label: 'Withdrawn early', bg: '#EDE9FE', color: '#6D28D9' }
        : expired
          ? { label: 'Expired', bg: '#F3F4F6', color: '#4B5563' }
          : moderationTone === 'rejected' || request.begStatus === 'cancelled' || request.begStatus === 'rejected'
            ? { label: request.begStatus === 'cancelled' ? 'Cancelled' : 'Rejected', bg: '#FDECEC', color: '#EF4444' }
            : { label: moderationTone === 'flagged' || request.begStatus === 'flagged' ? 'In review' : 'Pending', bg: '#FEF3C7', color: '#B45309' };
  const ended =
    expired ||
    withdrawn ||
    fulfilledEarly ||
    request.begStatus === 'funded' ||
    request.begStatus === 'cancelled' ||
    request.begStatus === 'rejected';
  const closedNotice = request.begStatus === 'funded' || fulfilledEarly
    ? 'This request is complete.'
    : withdrawn
      ? 'This request was withdrawn early.'
      : expired
        ? 'This request has expired.'
        : null;

  useEffect(() => {
    if (resharePending.current == null || (request.allowReshare !== false) === resharePending.current) {
      resharePending.current = null;
      setReshareOn(request.allowReshare !== false);
    }
  }, [request.allowReshare]);

  const reactionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const reaction of reactions?.reactions ?? []) map.set(reaction.emoji, reaction.count);
    return map;
  }, [reactions]);
  const reactionTotal = reactions?.totalReactions ?? 0;
  const visibleDonors = showAllDonors ? donations : donations.slice(0, 3);
  const firstDonationAt = useMemo(() => {
    const stamps = donations
      .map((row) => new Date(row.created_at).getTime())
      .filter((value) => Number.isFinite(value));
    if (stamps.length === 0) return null;
    return new Date(Math.min(...stamps)).toISOString();
  }, [donations]);
  const testimonyOpen =
    request.begStatus === 'funded' ||
    request.begStatus === 'withdrawn' ||
    request.isWithdrawn === true;
  const onLatestUpdate = useCallback((createdAt: string | null) => {
    setLastUpdateAt(createdAt);
  }, []);
  const history = [
    { key: 'created', title: 'Request created', at: request.createdAt, icon: <HistoryCreatedIcon />, bg: '#EAF3FE' },
    ...(request.approved && lastUpdateAt
      ? [{
          key: 'updated',
          title: 'Last update',
          at: lastUpdateAt,
          icon: <Ionicons name="create-outline" size={14} color="#B45309" />,
          bg: '#FEF3C7',
        }]
      : []),
    ...(request.approved
      ? [{ key: 'approved', title: 'Approved by Plz', at: request.approvedAt ?? '', icon: <HistoryApprovedIcon />, bg: '#D6F5E5' }]
      : []),
    ...(firstDonationAt
      ? [{ key: 'donation', title: 'First donation received', at: firstDonationAt, icon: <HistoryDonationIcon />, bg: '#FDECEC' }]
      : []),
  ].sort((a, b) => {
    const aTime = a.at ? new Date(a.at).getTime() : 0;
    const bTime = b.at ? new Date(b.at).getTime() : 0;
    return aTime - bTime;
  });

  const onToggleReshare = async (enabled: boolean) => {
    if (ended || resharePending.current != null) return;
    resharePending.current = enabled;
    setReshareOn(enabled);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        resharePending.current = null;
        setReshareOn(request.allowReshare !== false);
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      const saved = await setOwnBegReshare(token, request.id, enabled);
      resharePending.current = saved;
      setReshareOn(saved);
      onReshareChanged(saved);
    } catch (error) {
      resharePending.current = null;
      setReshareOn(request.allowReshare !== false);
      Alert.alert('Could not update sharing', formatPlizApiErrorForUser(error));
    }
  };

  const onMarkFulfilled = () => {
    if (ended) return;
    onFulfill();
  };

  return (
    <View style={styles.page}>
      <View style={styles.card}>
        <View style={styles.titleRow}>
          <View style={styles.categoryBadge}>
            <Ionicons name={categoryIcon} size={24} color={NAVY} />
          </View>
          <Text style={styles.title}>{request.title?.trim() || request.text}</Text>
        </View>
        <View style={styles.metaRow}>
          <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
            <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
          </View>
          <Text style={styles.meta}>
            {request.categoryLabel} · Posted {request.timeAgo}
          </Text>
        </View>
        <View style={styles.divider} />
        {request.fullDescription ? <Text style={styles.description}>{request.fullDescription}</Text> : null}
      </View>

      {request.approved ? (
        <RequestUpdatesThread
          begId={request.id}
          canPost={request.begStatus === 'active' && request.isWithdrawn !== true}
          composerVisible={updateComposerOpen}
          onCloseComposer={() => setUpdateComposerOpen(false)}
          onLatestChange={onLatestUpdate}
        />
      ) : null}

      {closedNotice ? (
        <View style={[styles.liveBanner, styles.closedBanner]}>
          <Text style={styles.closedBannerText}>{closedNotice}</Text>
        </View>
      ) : moderationMessage ? (
        <View
          style={[
            styles.liveBanner,
            moderationTone === 'rejected' && styles.bannerRejected,
            moderationTone === 'flagged' && styles.bannerFlagged,
          ]}
        >
          <Text style={styles.liveText}>{moderationMessage}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.amountHeader}>
          <WalletIcon />
          <Text style={styles.amountTitle}>Amount reached</Text>
          <View style={styles.percentPill}>
            <Text style={styles.percentText}>{request.percent}%</Text>
          </View>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, request.percent))}%` }]} />
        </View>
        <View style={styles.amountRow}>
          <Text style={styles.raised}>{formatNaira(request.raised)}</Text>
          <Text style={styles.goal}>of {formatNaira(request.goal)}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Manage request</Text>
        <Text style={styles.cardHint}>Only you can see these options.</Text>
        {request.approved ? (
          <ManageRow
            iconBg="#EAF3FE"
            icon={<Ionicons name="megaphone-outline" size={20} color={BLUE} />}
            title="Post an update"
            detail="Share how this request is going."
            onPress={() => setUpdateComposerOpen(true)}
            disabled={ended || request.begStatus !== 'active'}
          />
        ) : null}
        {canShare ? (
          <ManageRow
            iconBg="#EAF3FE"
            icon={<ShareIcon />}
            title="Share request"
            detail="Reach more givers with your request link."
            onPress={onShare}
            disabled={ended}
          />
        ) : null}
        {!closed && request.approved ? (
          <ManageRow
            iconBg="#EDE9FE"
            icon={<FulfilledIcon />}
            title="Mark as fulfilled"
            detail="Your need has been met, even if the target wasn’t reached."
            onPress={onMarkFulfilled}
            disabled={ended}
          />
        ) : null}
        {canCancel ? (
          <ManageRow
            iconBg="#FDECEC"
            icon={<CancelIcon />}
            title="Cancel request"
            titleColor="#EF4444"
            detail="Stop this request. This can’t be undone."
            onPress={onCancel}
            disabled={ended}
          />
        ) : null}
        {canEdit ? (
          <ManageRow
            iconBg="#EAF3FE"
            icon={<Ionicons name="create-outline" size={20} color={BLUE} />}
            title="Edit request"
            detail="Update this request before it is approved."
            onPress={onEdit}
            disabled={ended}
          />
        ) : null}
        {canToggleReshare ? (
          <Pressable
            style={[styles.manageRow, ended && styles.manageRowDisabled]}
            onPress={() => void onToggleReshare(!reshareOn)}
            disabled={ended}
            accessibilityRole="switch"
            accessibilityState={{ checked: reshareOn, disabled: ended }}
          >
            <View style={[styles.manageIcon, { backgroundColor: '#EAF3FE' }]}>
              <ShareIcon />
            </View>
            <View style={styles.manageCopy}>
              <Text style={styles.manageTitle}>Let others share this request</Text>
              <Text style={styles.manageDetail}>You can always share your own approved request.</Text>
            </View>
            <Switch
              value={reshareOn}
              onValueChange={(value) => void onToggleReshare(value)}
              disabled={ended}
              trackColor={{ false: '#94A3B8', true: BLUE }}
              thumbColor="#FFFFFF"
              ios_backgroundColor="#94A3B8"
              pointerEvents="none"
            />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.evidenceHeader}>
          <Text style={styles.cardTitle}>Evidence</Text>
          <Pressable onPress={onAddEvidence} disabled={evidenceUploading} accessibilityRole="button">
            <Text style={styles.addEvidence}>{evidenceUploading ? 'Uploading…' : 'Add'}</Text>
          </Pressable>
        </View>
        <Text style={styles.cardHint}>Shared by the requester to help donors review this request.</Text>
        {evidenceLoading ? (
          <ActivityIndicator color={BLUE} style={styles.evidenceLoading} />
        ) : evidence.length === 0 ? (
          <Text style={styles.empty}>No evidence attached yet.</Text>
        ) : (
          evidence.map((item, index) => (
            <View key={item.id}>
            <View style={styles.evidenceRow}>
              <LinearGradient
                colors={['#CFE3FB', '#9DB8D8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.evidenceThumb}
              >
                <PhotoIcon />
              </LinearGradient>
              <View style={styles.evidenceCopy}>
                <Text style={styles.evidenceName} numberOfLines={1}>
                  {item.fileName}
                </Text>
                <Text style={styles.evidenceMeta}>
                  {item.fileType} · {Math.max(1, Math.ceil(item.fileSize / 1024))} KB
                </Text>
              </View>
              {item.url ? (
                <Pressable
                  style={styles.viewButton}
                  onPress={() => onViewEvidence(index)}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${item.fileName}`}
                >
                  <ViewIcon />
                  <Text style={styles.viewLabel}>View</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.evidenceTools}>
              <Text style={styles.evidenceMeta}>Sensitive</Text>
              <Switch
                value={Boolean(item.isSensitive)}
                onValueChange={(next) => onToggleEvidenceSensitivity(item, next)}
                trackColor={{ false: '#E5E7EB', true: BLUE }}
                thumbColor="#FFFFFF"
                ios_backgroundColor="#E5E7EB"
              />
              <Pressable onPress={() => onDeleteEvidence(item)} accessibilityLabel="Delete evidence">
                <Ionicons name="trash-outline" size={18} color="#EF4444" />
              </Pressable>
            </View>
            </View>
          ))
        )}
      </View>

      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <DonorsIcon />
          <Text style={styles.sectionTitle}>Donors</Text>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{donorTotal}</Text>
          </View>
        </View>
        {donations.length > 3 ? (
          <Pressable
            style={styles.seeAll}
            onPress={() => setShowAllDonors((open) => !open)}
            accessibilityRole="button"
          >
            <Text style={styles.seeAllText}>{showAllDonors ? 'Show less' : 'See all'}</Text>
            <SeeAllIcon />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.card}>
        {donorsLoading ? (
          <ActivityIndicator color={BLUE} style={styles.evidenceLoading} />
        ) : visibleDonors.length === 0 ? (
          <Text style={styles.empty}>No donations yet. Share your request so others can contribute.</Text>
        ) : (
          visibleDonors.map((row, index) => {
            const anonymous = row.is_anonymous || !row.donor_name?.trim() || row.donor_name.trim().toLowerCase() === 'anonymous';
            const name = anonymous ? 'Anonymous giver' : row.donor_name!.trim();
            return (
              <View key={row.id} style={[styles.donorRow, index > 0 && styles.rowBorder]}>
                {anonymous ? (
                  <View style={styles.anonymousAvatar}>
                    <AnonymousIcon />
                  </View>
                ) : (
                  <View style={[styles.donorAvatar, { backgroundColor: avatarColorFromSeed(row.id) }]}>
                    <Text style={styles.donorInitials}>{donorInitials(name)}</Text>
                  </View>
                )}
                <View style={styles.donorCopy}>
                  <Text style={styles.donorName}>{name}</Text>
                  <Text style={styles.donorTime}>{formatBegCreatedTimeAgo(row.created_at)}</Text>
                </View>
                <Text style={styles.donorAmount}>{formatNaira(Number(row.amount) || 0)}</Text>
              </View>
            );
          })
        )}
      </View>
      <Text style={styles.footnote}>Donors who choose to stay private appear as “Anonymous giver”.</Text>

      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <Text style={styles.sparkle}>✨</Text>
          <Text style={styles.sectionTitle}>Reactions</Text>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{reactionTotal}</Text>
          </View>
        </View>
      </View>
      <View style={styles.reactionRow}>
        {requestReactionChoices(reactions?.userReaction).map(({ emoji, label }) => {
          const selected = reactions?.userReaction === emoji;
          return (
            <Pressable
              key={emoji}
              style={[styles.reactionPill, selected && styles.reactionPillSelected]}
              onPress={() => onToggleReaction(emoji)}
              disabled={Boolean(reactionBusy)}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
            >
              <Text style={styles.reactionEmoji}>{emoji}</Text>
              <Text style={styles.reactionCount}>{reactionCounts.get(emoji) ?? 0}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <CommentIcon />
          <Text style={styles.sectionTitle}>Comments</Text>
          <View style={styles.countPill}>
            <Text style={styles.countText}>{commentCount}</Text>
          </View>
        </View>
      </View>
      <RequestCommentsThread
        begId={request.id}
        canCompose={request.approved === true}
        currentUserId={currentUserId}
        appearance="owner"
        composerInitial={request.initial}
        composerColor={request.avatarColor}
        onCountChange={setCommentCount}
      />

      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <TestimonyIcon />
          <Text style={styles.sectionTitle}>Your testimony</Text>
        </View>
      </View>
      <Pressable
        style={styles.testimonyCard}
        disabled={!testimonyOpen}
        onPress={() => router.push('/(tabs)/share-story' as Href)}
        accessibilityRole={testimonyOpen ? 'button' : 'text'}
      >
        <View style={styles.testimonyIcon}>
          {testimonyOpen ? <LockOpenIcon /> : <LockIcon />}
        </View>
        <View style={styles.testimonyCopy}>
          <Text style={styles.testimonyTitle}>
            {testimonyOpen
              ? 'Share how this help made a difference'
              : 'Unlocks when your request is fulfilled or funded'}
          </Text>
          <Text style={styles.testimonyDetail}>
            {testimonyOpen
              ? 'Your story appears in Stories.'
              : 'Then you can share how this help made a difference. Your story appears in Stories.'}
          </Text>
        </View>
      </Pressable>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>History</Text>
      </View>
      <View style={styles.card}>
        {history.map((event, index) => (
          <View key={event.key} style={styles.historyRow}>
            <View style={styles.historyRail}>
              <View style={[styles.historyIcon, { backgroundColor: event.bg }]}>{event.icon}</View>
              {index < history.length - 1 ? <View style={styles.historyLine} /> : null}
            </View>
            <View style={styles.historyCopy}>
              <Text style={styles.historyTitle}>{event.title}</Text>
              {event.at ? <Text style={styles.historyTime}>{historyStamp(event.at)}</Text> : null}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function ManageRow({
  iconBg,
  icon,
  title,
  titleColor = NAVY,
  detail,
  onPress,
  disabled = false,
}: {
  iconBg: string;
  icon: ReactNode;
  title: string;
  titleColor?: string;
  detail: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.manageRow, disabled && styles.manageRowDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <View style={[styles.manageIcon, { backgroundColor: iconBg }]}>{icon}</View>
      <View style={styles.manageCopy}>
        <Text style={[styles.manageTitle, { color: titleColor }]}>{title}</Text>
        <Text style={styles.manageDetail}>{detail}</Text>
      </View>
      <ChevronIcon />
    </Pressable>
  );
}

const cardShadow = {
  shadowColor: '#0F172A',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.06,
  shadowRadius: 5,
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  page: {
    gap: 8,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 22,
    paddingHorizontal: 17,
    paddingTop: 18,
    paddingBottom: 16,
    ...cardShadow,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  categoryBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFE4DC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: NAVY,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  statusPill: {
    height: 24,
    borderRadius: 999,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  meta: {
    fontSize: 12.5,
    fontWeight: '500',
    color: MUTED,
  },
  divider: {
    height: 1,
    backgroundColor: LINE,
    marginTop: 12,
  },
  description: {
    marginTop: 12,
    fontSize: 14.5,
    lineHeight: 22,
    color: '#1E293B',
  },
  liveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EAF3FE',
    borderWidth: 1,
    borderColor: '#CFE3FB',
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  bannerRejected: {
    backgroundColor: '#FDECEC',
    borderColor: '#FECACA',
  },
  bannerFlagged: {
    backgroundColor: '#FFEDD5',
    borderColor: '#FDBA74',
  },
  closedBanner: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
  },
  closedBannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#374151',
  },
  liveText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#1F4F8F',
  },
  amountHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  amountTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    color: NAVY,
  },
  percentPill: {
    backgroundColor: '#EAF3FE',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  percentText: {
    color: BLUE,
    fontSize: 12.5,
    fontWeight: '700',
  },
  track: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EBEDF0',
    marginTop: 12,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: BLUE,
  },
  amountRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  raised: {
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: NAVY,
  },
  goal: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: NAVY,
  },
  cardHint: {
    marginTop: 3,
    marginBottom: 4,
    fontSize: 12.5,
    lineHeight: 17,
    color: MUTED,
  },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingVertical: 14,
  },
  manageRowDisabled: {
    opacity: 0.4,
  },
  manageIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  manageTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: NAVY,
  },
  manageDetail: {
    fontSize: 12,
    lineHeight: 16,
    color: MUTED,
  },
  evidenceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addEvidence: {
    color: BLUE,
    fontSize: 14,
    fontWeight: '700',
  },
  evidenceLoading: {
    marginVertical: 12,
  },
  empty: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 18,
    paddingVertical: 8,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingVertical: 12,
  },
  evidenceThumb: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evidenceCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  evidenceName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: NAVY,
  },
  evidenceMeta: {
    fontSize: 11.5,
    fontWeight: '500',
    color: MUTED,
  },
  evidenceTools: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: -4,
    marginBottom: 8,
  },
  viewButton: {
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CFE3FB',
    backgroundColor: '#EAF3FE',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  viewLabel: {
    color: BLUE,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: NAVY,
  },
  countPill: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 7,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    color: BLUE,
    fontSize: 12,
    fontWeight: '700',
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    color: BLUE,
    fontSize: 13,
    fontWeight: '700',
  },
  donorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  donorAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anonymousAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E3E7ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donorInitials: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  donorCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  donorName: {
    fontSize: 14,
    fontWeight: '700',
    color: NAVY,
  },
  donorTime: {
    fontSize: 11.5,
    color: MUTED,
  },
  donorAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: NAVY,
  },
  footnote: {
    fontSize: 12,
    lineHeight: 17,
    color: MUTED,
  },
  sparkle: {
    fontSize: 17,
  },
  reactionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  reactionPill: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    backgroundColor: '#F1F3F6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  reactionPillSelected: {
    backgroundColor: '#EAF3FE',
  },
  reactionEmoji: {
    fontSize: 16,
  },
  reactionCount: {
    fontSize: 13,
    fontWeight: '600',
    color: NAVY,
  },
  testimonyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 22,
    paddingHorizontal: 17,
    paddingVertical: 18,
    ...cardShadow,
  },
  testimonyIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F1F3F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  testimonyCopy: {
    flex: 1,
    gap: 3,
  },
  testimonyTitle: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '700',
    color: NAVY,
  },
  testimonyDetail: {
    fontSize: 12.5,
    lineHeight: 18,
    color: MUTED,
  },
  historyRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 8,
  },
  historyRail: {
    width: 28,
    alignItems: 'center',
  },
  historyIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyLine: {
    width: 2,
    flex: 1,
    minHeight: 16,
    backgroundColor: '#E3E7ED',
    marginTop: 4,
  },
  historyCopy: {
    flex: 1,
    gap: 1,
    paddingTop: 4,
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: NAVY,
  },
  historyTime: {
    fontSize: 12,
    lineHeight: 16,
    color: MUTED,
  },
});
