import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Dimensions,
  Keyboard,
  type KeyboardEvent,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import AttachPhotoIcon from '@/assets/icons/chat/attach-photo.svg';
import AttachProgressIcon from '@/assets/icons/chat/attach-progress.svg';
import { ChatAttachmentViewer, type ChatAttachmentPreview } from '@/components/chat/ChatAttachmentViewer';
import { ChatMessageSkeleton } from '@/components/chat/ChatMessageSkeleton';
import { AppHeaderTitleRow } from '@/components/layout/AppHeaderTitleRow';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useCurrentUser } from '@/contexts/CurrentUserContext';
import { useUnreadSupportMessageCount } from '@/hooks/useUnreadSupportMessageCount';
import {
  getUserAdminChats,
  getUserBroadcast,
  getUserBroadcasts,
  getUserChatMessages,
  markBroadcastRead,
  replyToBroadcast,
  sendUserChatMessage,
  sendUserChatMessageWithAttachment,
  startUserSupportChat,
  type AdminBroadcast,
  type AdminChatMessage,
  type AdminChatSummary,
} from '@/lib/api/admin-chat';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { withUnauthorizedRecovery } from '@/lib/auth/session-expired';
import { navigateToHome } from '@/lib/navigation/home-navigation';
import {
  pickSupportChatDocument,
  pickSupportChatImage,
  type SupportChatPickedFile,
} from '@/lib/chat/support-attachment';
import { queryKeys } from '@/lib/query/query-keys';
import { setActiveSupportChatId } from '@/lib/realtime/support-chat-active';
import { emitSupportChatTyping, setViewingChatId } from '@/lib/realtime/support-chat-socket';

/** Figma Plz Support hub — primary blue */
const ACCENT = '#2B8AEB';
const BG_PAGE = '#F8F9FB';
const SLATE_900 = '#0F172A';
const SLATE_500 = '#64748B';
const SLATE_200 = '#E5E8EE';
const CHAT_EMOJIS = ['😀', '😂', '❤️', '👍', '🙏', '🎉', '😢', '🤔'];

type InboxFilter = 'chats' | 'announcements';
type ChatListFilter = 'active' | 'unread' | 'closed' | 'all';

type InboxItem =
  | { kind: 'chat'; chat: AdminChatSummary; sortAt: number }
  | { kind: 'broadcast'; broadcast: AdminBroadcast; sortAt: number };

function formatInboxTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 60) return 'now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) {
    const d = new Date(t);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  const day = Math.floor(hr / 24);
  if (day === 1) return 'Yesterday';
  if (day < 7) return `${day}d`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatMessageTime(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  return new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function chatPreview(chat: AdminChatSummary): string {
  const last = chat.lastMessage ?? chat.messages?.[chat.messages.length - 1];
  if (!last) return chat.status === 'closed' ? 'Resolved' : 'No messages yet';
  const prefix = last.senderType === 'user' ? 'You: ' : '';
  return `${prefix}${last.content}`;
}

function chatSortTime(chat: AdminChatSummary): number {
  const last = chat.lastMessage ?? chat.messages?.[chat.messages.length - 1];
  const iso = last?.createdAt ?? chat.updatedAt;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/** Defensive: duplicate ids should never render (race: socket + optimistic + success). */
function dedupeMessagesById(messages: AdminChatMessage[]): AdminChatMessage[] {
  const seen = new Set<string>();
  const out: AdminChatMessage[] = [];
  for (const m of messages) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

function dayDividerLabel(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

type ThreadListItem =
  | { type: 'divider'; key: string; label: string }
  | { type: 'message'; key: string; message: AdminChatMessage }
  | { type: 'system_resolved'; key: string };

function SendingAttachmentBubble({
  fileName,
  imageUri,
  caption,
}: {
  fileName: string;
  imageUri: string | null;
  caption?: string;
}) {
  const spin = useRef(new Animated.Value(0)).current;
  const [percent, setPercent] = useState(8);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    animation.start();
    const timer = setInterval(() => {
      setPercent((current) => (current >= 92 ? current : current + Math.max(1, Math.round((92 - current) * 0.12))));
    }, 320);
    return () => {
      animation.stop();
      clearInterval(timer);
    };
  }, [spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.uploadWrap}>
      <LinearGradient
        colors={['#2B8AEB', '#1F4F8F']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.uploadBubble}
      >
        <View style={styles.uploadMedia}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={['#CFE3FB', '#9DB8D8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          )}
          <View style={styles.uploadScrim}>
            <View style={styles.uploadBadge}>
              <Animated.View style={{ transform: [{ rotate }] }}>
                <AttachProgressIcon />
              </Animated.View>
              {imageUri ? (
                <View style={styles.uploadPhoto} pointerEvents="none">
                  <AttachPhotoIcon />
                </View>
              ) : null}
            </View>
          </View>
        </View>
        <Text style={styles.uploadCaption} numberOfLines={1}>
          {fileName} · Uploading {percent}%
        </Text>
        {caption ? (
          <Text style={styles.uploadMessage}>{caption}</Text>
        ) : null}
      </LinearGradient>
      <Text style={styles.uploadSending}>Sending…</Text>
    </View>
  );
}

function userMessageDeliveryLabel(m: AdminChatMessage): string | null {
  if (m.sendState === 'sending') return 'Sending…';
  if (m.sendState === 'failed') return null;
  if (m.readAt) return 'Read';
  if (m.deliveredAt) return 'Delivered';
  return 'Sent';
}

function broadcastTopicChip(broadcast: AdminBroadcast): {
  label: string;
  tone: 'brand' | 'muted' | 'success';
} {
  if (broadcast.isUnread) {
    return { label: 'New', tone: 'brand' };
  }
  if (broadcast.hasReplied) {
    return { label: 'Replied', tone: 'success' };
  }
  return { label: 'Announcement', tone: 'muted' };
}

function SupportAvatar({
  name: _name,
  variant = 'support',
  size = 48,
  showOnlineDot,
}: {
  name: string;
  variant?: 'support' | 'announcement';
  size?: number;
  /** Shown for assigned support agent when they are connected (socket registry). */
  showOnlineDot?: boolean;
}) {
  const color = variant === 'announcement' ? '#7C3AED' : ACCENT;

  return (
    <View style={styles.supportAvatarWrap}>
      <View
        style={[
          styles.avatar,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          },
        ]}
      >
        {variant === 'announcement' ? (
          <Ionicons name="megaphone" size={size * 0.42} color="#FFFFFF" />
        ) : (
          <Ionicons name="headset-outline" size={size * 0.46} color="#FFFFFF" />
        )}
      </View>
      {showOnlineDot ? <View style={styles.supportAvatarOnlineDot} /> : null}
    </View>
  );
}

function HubInboxRow({
  title,
  preview,
  timeLabel,
  unreadCount,
  topicChip,
  avatarName,
  avatarVariant = 'support',
  showReadReceipt,
  isLast,
  onPress,
}: {
  title: string;
  preview: string;
  timeLabel: string;
  unreadCount: number;
  topicChip?: { label: string; tone: 'brand' | 'muted' | 'success' } | null;
  avatarName: string;
  avatarVariant?: 'support' | 'announcement';
  showReadReceipt?: boolean;
  isLast: boolean;
  onPress: () => void;
}) {
  const hasUnread = unreadCount > 0;
  const chipBg =
    topicChip?.tone === 'brand'
      ? '#EAF3FE'
      : topicChip?.tone === 'success'
        ? '#D1FAE5'
        : '#F1F3F6';
  const chipText =
    topicChip?.tone === 'brand' ? ACCENT : topicChip?.tone === 'success' ? '#059669' : SLATE_500;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.hubRow,
        !isLast && styles.hubRowBorder,
        pressed && styles.hubRowPressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <SupportAvatar name={avatarName} variant={avatarVariant} size={48} />
      <View style={styles.hubRowMain}>
        <View style={styles.hubRowTitleLine}>
          <Text style={[styles.hubTitle, hasUnread && styles.hubTitleUnread]} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.supportBadge}>
            <Ionicons name="shield-checkmark" size={12} color={ACCENT} />
          </View>
        </View>
        {topicChip ? (
          <View style={[styles.hubTopicChip, { backgroundColor: chipBg }]}>
            <Text style={[styles.hubTopicChipText, { color: chipText }]} numberOfLines={1}>
              {topicChip.label}
            </Text>
          </View>
        ) : null}
        <Text
          style={[styles.hubPreview, hasUnread ? styles.hubPreviewUnread : styles.hubPreviewRead]}
          numberOfLines={1}
        >
          {preview}
        </Text>
      </View>
      <View style={styles.hubRowMeta}>
        <Text
          style={[styles.hubTime, hasUnread ? styles.hubTimeUnread : styles.hubTimeRead]}
          numberOfLines={1}
        >
          {timeLabel}
        </Text>
        {hasUnread ? (
          <View style={styles.hubUnreadBadge}>
            <Text style={styles.hubUnreadBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
          </View>
        ) : showReadReceipt ? (
          <Ionicons name="checkmark-done" size={18} color={ACCENT} />
        ) : null}
      </View>
    </Pressable>
  );
}

function SupportHubHero({ onStartChat, busy }: { onStartChat: () => void; busy: boolean }) {
  return (
    <LinearGradient
      colors={['#2B8AEB', '#1F4F8F', '#1B2A4A']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.heroCard}
    >
      <View style={styles.heroTopRow}>
        <View style={styles.heroIconCircle}>
          <Ionicons name="headset-outline" size={24} color="#FFFFFF" />
        </View>
        <View style={styles.heroOnlineRow}>
          <View style={styles.heroOnlineDot} />
          <Text style={styles.heroOnlineText}>Support agents are here to help</Text>
        </View>
      </View>
      <Text style={styles.heroHeadline}>Need help? Chat with an agent</Text>
      <Text style={styles.heroSub}>
        Ask us anything.
      </Text>
      <Pressable
        style={({ pressed }) => [styles.heroCta, pressed && { opacity: 0.92 }]}
        onPress={onStartChat}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Start a new chat"
      >
        {busy ? (
          <ActivityIndicator color={ACCENT} />
        ) : (
          <>
            <Ionicons name="chatbubbles-outline" size={20} color={ACCENT} />
            <Text style={styles.heroCtaText}>Start a new chat</Text>
          </>
        )}
      </Pressable>
    </LinearGradient>
  );
}

function SegmentedInboxTabs({
  active,
  onChange,
  onFilterPress,
  onFilterClose,
  filterOpen,
  onFilterSelect,
  onClearFilter,
  chatFilter,
  chatsUnreadCount,
  announcementsUnreadCount,
}: {
  active: InboxFilter;
  onChange: (next: InboxFilter) => void;
  onFilterPress: () => void;
  onFilterClose: () => void;
  filterOpen: boolean;
  onFilterSelect: (filter: ChatListFilter) => void;
  onClearFilter: () => void;
  chatFilter: ChatListFilter;
  chatsUnreadCount: number;
  announcementsUnreadCount: number;
}) {
  const filterButtonRef = useRef<View>(null);
  const { width: windowWidth } = useWindowDimensions();
  const [dropdownAnchor, setDropdownAnchor] = useState({ top: 0, right: 12 });
  const [segmentWidth, setSegmentWidth] = useState(0);
  const tabPosition = useRef(new Animated.Value(active === 'chats' ? 0 : 1)).current;
  const segmentContentWidth = Math.max(0, segmentWidth - 12);
  const chatsSegmentWidth = segmentContentWidth * 0.42;
  const announcementsSegmentWidth = segmentContentWidth - chatsSegmentWidth;

  useEffect(() => {
    Animated.timing(tabPosition, {
      toValue: active === 'chats' ? 0 : 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [active, tabPosition]);

  const toggleFilterDropdown = () => {
    if (filterOpen) {
      onFilterClose();
      return;
    }
    filterButtonRef.current?.measureInWindow((x, y, width, height) => {
      setDropdownAnchor({
        top: y + height + 6,
        right: Math.max(12, windowWidth - (x + width)),
      });
      onFilterPress();
    });
  };

  return (
    <View style={styles.segmentOuter}>
      <View
        style={styles.segmentPill}
        onLayout={(event) => setSegmentWidth(event.nativeEvent.layout.width)}
      >
        {segmentWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.segmentSlidingIndicator,
              {
                width: tabPosition.interpolate({
                  inputRange: [0, 1],
                  outputRange: [chatsSegmentWidth, announcementsSegmentWidth],
                }),
                transform: [
                  {
                    translateX: tabPosition.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, chatsSegmentWidth + 4],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}
        <Pressable
          style={[
            styles.segmentItem,
            styles.chatSegmentItem,
            active === 'chats' && styles.segmentItemActive,
          ]}
          onPress={() => onChange('chats')}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === 'chats' }}
        >
          <Text style={[styles.segmentLabel, active === 'chats' && styles.segmentLabelActive]}>Chats</Text>
          <View style={[styles.segmentCount, active === 'chats' ? styles.segmentCountOn : styles.segmentCountOff]}>
            <Text style={[styles.segmentCountText, active === 'chats' && styles.segmentCountTextOn]}>
              {chatsUnreadCount}
            </Text>
          </View>
        </Pressable>
        <Pressable
          style={[
            styles.segmentItem,
            styles.announcementSegmentItem,
            active === 'announcements' && styles.segmentItemActive,
          ]}
          onPress={() => onChange('announcements')}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === 'announcements' }}
        >
          <Text style={[styles.segmentLabel, active === 'announcements' && styles.segmentLabelActive]}>
            Announcements
          </Text>
          <View
            style={[
              styles.segmentCount,
              active === 'announcements' ? styles.segmentCountOn : styles.segmentCountOff,
            ]}
          >
            <Text
              style={[styles.segmentCountText, active === 'announcements' && styles.segmentCountTextOn]}
            >
              {announcementsUnreadCount}
            </Text>
          </View>
        </Pressable>
      </View>
      {active === 'chats' ? (
        <Pressable
          ref={filterButtonRef}
          style={[
            styles.segmentFilterBtn,
            chatFilter !== 'active' && styles.segmentFilterBtnActive,
          ]}
          onPress={toggleFilterDropdown}
          accessibilityRole="button"
          accessibilityLabel={`Filter chats, currently ${chatFilter}`}
        >
          <Ionicons
            name="funnel-outline"
            size={19}
            color={chatFilter === 'active' ? SLATE_500 : ACCENT}
          />
          {chatFilter !== 'active' ? (
            <View style={styles.filterCountBadge}>
              <Text style={styles.filterCountBadgeText}>1</Text>
            </View>
          ) : null}
        </Pressable>
      ) : (
        <View style={styles.segmentFilterSpacer} />
      )}
      {active === 'chats' && filterOpen ? (
        <Modal
          visible
          transparent
          animationType="none"
          statusBarTranslucent
          onRequestClose={onFilterClose}
        >
          <View style={styles.dropdownLayer}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onFilterClose}
              accessibilityLabel="Close chat filters"
            />
            <View style={[styles.filterDropdown, dropdownAnchor]}>
              <Text style={styles.filterDropdownTitle}>Show chats</Text>
              {CHAT_FILTER_OPTIONS.map((option) => {
                const isSelected = chatFilter === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={[
                      styles.filterDropdownOption,
                      isSelected && styles.filterDropdownOptionSelected,
                    ]}
                    onPress={() => onFilterSelect(option.value)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                  >
                    <Ionicons
                      name={option.icon}
                      size={19}
                      color={isSelected ? ACCENT : SLATE_500}
                    />
                    <View style={styles.filterOptionCopy}>
                      <Text
                        style={[
                          styles.filterOptionLabel,
                          isSelected && styles.filterOptionLabelSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                      <Text style={styles.filterOptionDescription}>{option.description}</Text>
                    </View>
                    <Ionicons
                      name={isSelected ? 'checkbox' : 'square-outline'}
                      size={21}
                      color={isSelected ? ACCENT : '#9CA3AF'}
                    />
                  </Pressable>
                );
              })}
              {chatFilter !== 'active' ? (
                <Pressable style={styles.clearFilterButton} onPress={onClearFilter}>
                  <Ionicons name="close-circle-outline" size={18} color="#DC2626" />
                  <Text style={styles.clearFilterText}>Clear filter</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const CHAT_FILTER_OPTIONS: {
  value: ChatListFilter;
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    value: 'active',
    label: 'Active chats',
    description: 'Conversations that are still open',
    icon: 'chatbubble-ellipses-outline',
  },
  {
    value: 'unread',
    label: 'Unread chats',
    description: 'Open conversations with new messages',
    icon: 'mail-unread-outline',
  },
  {
    value: 'closed',
    label: 'Closed chats',
    description: 'Resolved conversations',
    icon: 'checkmark-circle-outline',
  },
  {
    value: 'all',
    label: 'All chats',
    description: 'Open and resolved conversations',
    icon: 'list-outline',
  },
];

export function AdminMessagesScreen({
  showInboxBack = true,
  includeBottomSafeArea = false,
  onThreadOpenChange,
}: {
  showInboxBack?: boolean;
  includeBottomSafeArea?: boolean;
  onThreadOpenChange?: (isOpen: boolean) => void;
} = {}) {
  const { signOut, user } = useCurrentUser();
  const { refreshUnreadSupportCount } = useUnreadSupportMessageCount();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{
    chatId?: string | string[];
    broadcastId?: string | string[];
    from?: string | string[];
  }>();
  const fromNotification = useMemo(() => {
    const raw = params.from;
    if (typeof raw === 'string') return raw === 'notification';
    if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0] === 'notification';
    return false;
  }, [params.from]);
  const deepLinkChatId = useMemo(() => {
    const raw = params.chatId;
    if (typeof raw === 'string' && raw.length > 0) return raw;
    if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].length > 0) return raw[0];
    return null;
  }, [params.chatId]);
  const deepLinkBroadcastId = useMemo(() => {
    const raw = params.broadcastId;
    if (typeof raw === 'string' && raw.length > 0) return raw;
    if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].length > 0) return raw[0];
    return null;
  }, [params.broadcastId]);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>('chats');
  const [chatListFilter, setChatListFilter] = useState<ChatListFilter>('active');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeBroadcast, setActiveBroadcast] = useState<AdminBroadcast | null>(null);
  const [draft, setDraft] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [replySentNotice, setReplySentNotice] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<SupportChatPickedFile | null>(null);
  const [openAttachment, setOpenAttachment] = useState<ChatAttachmentPreview | null>(null);
  const [attachmentBubbleVisible, setAttachmentBubbleVisible] = useState(false);
  const attachmentBubble = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const inboxTransition = useRef(new Animated.Value(1)).current;
  const prevActiveChatIdRef = useRef<string | null>(null);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayName = user?.profile?.displayName?.trim() || user?.username?.trim() || 'You';

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const screenHeight = Dimensions.get('screen').height;
    const onShow = (event: KeyboardEvent) => {
      const screenY = event.endCoordinates?.screenY;
      const height = event.endCoordinates?.height ?? 0;
      const overlap =
        typeof screenY === 'number' && screenY > 0
          ? Math.max(0, screenHeight - screenY)
          : height;
      setKeyboardInset(overlap);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    };
    const onHide = () => setKeyboardInset(0);
    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    attachmentBubble.stopAnimation();
    if (attachmentMenuOpen) {
      setAttachmentBubbleVisible(true);
      attachmentBubble.setValue(0);
      Animated.timing(attachmentBubble, {
        toValue: 1,
        delay: 80,
        duration: 260,
        easing: Easing.out(Easing.back(1.5)),
        useNativeDriver: true,
      }).start();
      return;
    }

    Animated.timing(attachmentBubble, {
      toValue: 0,
      duration: 140,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setAttachmentBubbleVisible(false);
    });
  }, [attachmentBubble, attachmentMenuOpen]);

  const broadcastListKey = queryKeys.supportBroadcasts({ page: 1, limit: 20 });
  const messagesQueryKey = (chatId: string) => queryKeys.supportChatMessages(chatId, 1, 50);

  const chatsQ = useQuery({
    queryKey: queryKeys.supportChats,
    queryFn: () => withUnauthorizedRecovery(signOut, (token) => getUserAdminChats(token)),
  });

  const broadcastsQ = useQuery({
    queryKey: broadcastListKey,
    queryFn: () =>
      withUnauthorizedRecovery(signOut, (token) => getUserBroadcasts(token, 1, 20)).then(
        (r) => r.broadcasts
      ),
  });

  const messagesQ = useQuery({
    queryKey: activeChatId ? messagesQueryKey(activeChatId) : ['support', 'chat-messages', 'none'],
    queryFn: () =>
      withUnauthorizedRecovery(signOut, (token) =>
        getUserChatMessages(token, activeChatId!, 1, 50)
      ),
    enabled: Boolean(activeChatId),
  });

  const typingIndicatorQ = useQuery({
    queryKey: activeChatId ? queryKeys.supportChatTyping(activeChatId) : ['support', 'typing', 'none'],
    queryFn: () => Promise.resolve({ typing: false }),
    enabled: Boolean(activeChatId),
    staleTime: Infinity,
  });

  const chats = useMemo(() => chatsQ.data ?? [], [chatsQ.data]);
  const broadcasts = useMemo(() => broadcastsQ.data ?? [], [broadcastsQ.data]);
  const messages = useMemo(
    () => dedupeMessagesById(messagesQ.data?.messages ?? []),
    [messagesQ.data?.messages]
  );
  const messagesLoading = messagesQ.isFetching;
  const loading = chatsQ.isPending || broadcastsQ.isPending;

  const changeInboxFilter = useCallback(
    (next: InboxFilter) => {
      setFilterDropdownOpen(false);
      if (next === filter) return;
      inboxTransition.stopAnimation();
      inboxTransition.setValue(0);
      setFilter(next);
      Animated.timing(inboxTransition, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    },
    [filter, inboxTransition]
  );

  const inboxTransitionStyle = {
    opacity: inboxTransition,
    transform: [
      {
        translateX: inboxTransition.interpolate({
          inputRange: [0, 1],
          outputRange: [12, 0],
        }),
      },
    ],
  };

  useEffect(() => {
    if (messagesQ.isSuccess && activeChatId) {
      void refreshUnreadSupportCount();
    }
  }, [activeChatId, messagesQ.isSuccess, refreshUnreadSupportCount]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        void refreshUnreadSupportCount();
      };
    }, [refreshUnreadSupportCount])
  );

  useEffect(() => {
    if (!deepLinkChatId || loading || activeChatId === deepLinkChatId) return;
    const match = chats.find((chat) => chat.id === deepLinkChatId);
    if (match) {
      setActiveBroadcast(null);
      setActiveChatId(deepLinkChatId);
      queryClient.setQueryData<AdminChatSummary[]>(queryKeys.supportChats, (prev) => {
        if (!prev) return prev;
        return prev.map((chat) =>
          chat.id === deepLinkChatId ? { ...chat, unreadCount: 0 } : chat
        );
      });
    }
  }, [activeChatId, chats, deepLinkChatId, loading, queryClient]);

  const markBroadcastOpened = useCallback(
    async (broadcast: AdminBroadcast) => {
      if (!broadcast.isUnread) return;
      try {
        await withUnauthorizedRecovery(signOut, (token) =>
          markBroadcastRead(token, broadcast.id)
        );
        queryClient.setQueryData<AdminBroadcast[]>(broadcastListKey, (prev) => {
          if (!prev) return prev;
          return prev.map((row) =>
            row.id === broadcast.id ? { ...row, isUnread: false } : row
          );
        });
        setActiveBroadcast((prev) =>
          prev?.id === broadcast.id ? { ...prev, isUnread: false } : prev
        );
        void refreshUnreadSupportCount();
      } catch {
        // Non-blocking — inbox still opens.
      }
    },
    [broadcastListKey, queryClient, refreshUnreadSupportCount, signOut]
  );

  const openBroadcast = useCallback(
    (broadcast: AdminBroadcast) => {
      setActiveChatId(null);
      setActiveBroadcast(broadcast);
      setReplyDraft('');
      setReplySentNotice(false);
      void markBroadcastOpened(broadcast);
    },
    [markBroadcastOpened]
  );

  useEffect(() => {
    if (!deepLinkBroadcastId || loading || activeBroadcast?.id === deepLinkBroadcastId) return;
    const match = broadcasts.find((broadcast) => broadcast.id === deepLinkBroadcastId);
    if (match) {
      openBroadcast(match);
      return;
    }
    void (async () => {
      try {
        const broadcast = await withUnauthorizedRecovery(signOut, (token) =>
          getUserBroadcast(token, deepLinkBroadcastId)
        );
        setActiveChatId(null);
        setActiveBroadcast(broadcast);
        setReplyDraft('');
        setReplySentNotice(false);
        queryClient.setQueryData<AdminBroadcast[]>(broadcastListKey, (prev) => {
          const list = prev ?? [];
          if (list.some((row) => row.id === broadcast.id)) {
            return list.map((row) => (row.id === broadcast.id ? broadcast : row));
          }
          return [broadcast, ...list];
        });
        void markBroadcastOpened(broadcast);
      } catch {
        // Deep link target missing — stay on inbox.
      }
    })();
  }, [
    activeBroadcast?.id,
    broadcastListKey,
    broadcasts,
    deepLinkBroadcastId,
    loading,
    markBroadcastOpened,
    openBroadcast,
    queryClient,
    signOut,
  ]);

  useEffect(() => {
    if (!messagesLoading && messages.length > 0) {
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false }));
    }
  }, [messages, messagesLoading]);

  const inboxItems = useMemo((): InboxItem[] => {
    const visibleChats = chats.filter((chat) => {
      const isClosed = chat.status.toLowerCase() === 'closed';
      if (chatListFilter === 'closed') return isClosed;
      if (chatListFilter === 'all') return true;
      if (chatListFilter === 'unread') return !isClosed && (chat.unreadCount ?? 0) > 0;
      return !isClosed;
    });
    const chatItems: InboxItem[] = visibleChats.map((chat) => ({
      kind: 'chat',
      chat,
      sortAt: chatSortTime(chat),
    }));
    const broadcastItems: InboxItem[] = broadcasts.map((broadcast) => ({
      kind: 'broadcast',
      broadcast,
      sortAt: Date.parse(broadcast.createdAt) || 0,
    }));

    const items = filter === 'chats' ? chatItems : broadcastItems;
    return items.sort((a, b) => b.sortAt - a.sortAt);
  }, [broadcasts, chatListFilter, chats, filter]);
  const unreadChatConversations = chats.filter((chat) => (chat.unreadCount ?? 0) > 0).length;
  const unreadBroadcastCount = broadcasts.filter((broadcast) => broadcast.isUnread).length;
  const totalUnreadMessageCount = useMemo(
    () => chats.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0),
    [chats]
  );

  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;
  const chatIsResolved = activeChat?.status === 'closed';
  const effectiveBottomSafeArea =
    includeBottomSafeArea || Boolean(onThreadOpenChange && (activeChatId || activeBroadcast));

  useEffect(() => {
    onThreadOpenChange?.(Boolean(activeChatId || activeBroadcast));
  }, [activeBroadcast, activeChatId, onThreadOpenChange]);

  const threadListItems = useMemo((): ThreadListItem[] => {
    const list: ThreadListItem[] = [];
    if (messages.length === 0) return list;
    let lastDay = '';
    for (const message of messages) {
      const day = dayDividerLabel(message.createdAt);
      if (day && day !== lastDay) {
        lastDay = day;
        list.push({ type: 'divider', key: `day-${day}-${message.id}`, label: day });
      }
      list.push({ type: 'message', key: message.id, message });
    }
    if (chatIsResolved) {
      list.push({ type: 'system_resolved', key: 'system-resolved' });
    }
    return list;
  }, [messages, chatIsResolved]);

  const startSupportLabel =
    filter === 'announcements'
      ? 'No announcements yet'
      : chatListFilter === 'closed'
        ? 'No closed chats'
        : chatListFilter === 'unread'
          ? 'No unread chats'
      : chats.length === 0 && broadcasts.length > 0
        ? 'No conversations yet'
        : 'No support messages yet';
  const startSupportBody =
    filter === 'announcements'
      ? 'When the Plz team sends an announcement, it will appear here.'
      : chatListFilter === 'closed'
        ? 'Resolved conversations will appear here.'
        : chatListFilter === 'unread'
          ? 'You are all caught up.'
      : chats.length === 0 && broadcasts.length > 0
        ? 'You can message the Plz team anytime — they will see your chat in their queue.'
        : 'Start a conversation with the Plz team or wait for an announcement.';
  const showStartSupportCta =
    filter !== 'announcements' && chatListFilter !== 'closed' && chatListFilter !== 'unread';

  /** PLZ-48: only report viewing_chat while this screen is focused (push when user navigates away). */
  useFocusEffect(
    useCallback(() => {
      if (activeChatId) {
        setActiveSupportChatId(activeChatId);
        setViewingChatId(activeChatId);
      }
      return () => {
        setActiveSupportChatId(null);
        setViewingChatId(null);
      };
    }, [activeChatId])
  );

  useEffect(() => {
    const prev = prevActiveChatIdRef.current;
    if (prev && prev !== activeChatId) {
      emitSupportChatTyping(prev, false);
      queryClient.setQueryData(queryKeys.supportChatTyping(prev), { typing: false });
    }
    prevActiveChatIdRef.current = activeChatId;
    if (typingIdleTimerRef.current) {
      clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
  }, [activeChatId, queryClient]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.supportChats }),
        queryClient.invalidateQueries({ queryKey: broadcastListKey }),
        ...(activeChatId
          ? [queryClient.invalidateQueries({ queryKey: messagesQueryKey(activeChatId) })]
          : []),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [activeChatId, broadcastListKey, queryClient]);

  const mSendMessage = useMutation({
    mutationFn: async ({
      chatId,
      content,
      tempId,
      file,
    }: {
      chatId: string;
      content: string;
      tempId: string;
      file?: SupportChatPickedFile | null;
    }) => {
      if (file) {
        return withUnauthorizedRecovery(signOut, (token) =>
          sendUserChatMessageWithAttachment(token, chatId, file, {
            content: content.trim() ? content : undefined,
          })
        );
      }
      return withUnauthorizedRecovery(signOut, (token) =>
        sendUserChatMessage(token, chatId, content)
      );
    },
    onMutate: async ({ chatId, content, tempId, file }) => {
      const mk = messagesQueryKey(chatId);
      await queryClient.cancelQueries({ queryKey: mk });
      const previousMessages = queryClient.getQueryData<{
        messages: AdminChatMessage[];
        total: number;
        pages: number;
      }>(mk);

      const optimistic: AdminChatMessage = {
        id: tempId,
        chatId,
        senderType: 'user',
        senderName: displayName,
        content: content.trim(),
        attachment: file
          ? {
              kind: file.mimeType.startsWith('image/') ? 'image' : 'document',
              fileName: file.name,
              mimeType: file.mimeType,
              sizeBytes: file.size,
              url: file.uri,
            }
          : null,
        isRead: true,
        createdAt: new Date().toISOString(),
        sendState: 'sending',
      };

      queryClient.setQueryData<{
        messages: AdminChatMessage[];
        total: number;
        pages: number;
      }>(mk, (old) => {
        const base = old ?? { messages: [], total: 0, pages: 1 };
        return {
          ...base,
          messages: [...base.messages, optimistic].sort(
            (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
          ),
        };
      });

      queryClient.setQueryData<AdminChatSummary[]>(queryKeys.supportChats, (prev) => {
        if (!prev) return prev;
        return prev.map((chat) =>
          chat.id === chatId
            ? {
                ...chat,
                status: chat.status === 'closed' ? 'active' : chat.status,
                lastMessage: {
                  content: content.trim() || (file?.mimeType.startsWith('image/') ? 'Photo' : file?.name || 'Attachment'),
                  senderType: 'user',
                  createdAt: optimistic.createdAt,
                },
                updatedAt: optimistic.createdAt,
                unreadCount: 0,
              }
            : chat
        );
      });

      return { previousMessages, mk, tempId };
    },
    onSuccess: (serverMsg, { chatId, tempId }, ctx) => {
      const mk = messagesQueryKey(chatId);
      queryClient.setQueryData<{ messages: AdminChatMessage[]; total: number; pages: number }>(
        mk,
        (old) => {
          if (!old) return old;
          const merged: AdminChatMessage = { ...serverMsg, sendState: 'sent' };
          const withoutDup = old.messages.filter((m) => m.id !== merged.id);
          let replaced = false;
          const mapped = withoutDup.map((m) => {
            if (m.id === tempId) {
              replaced = true;
              return merged;
            }
            return m;
          });
          const nextMessages = replaced
            ? mapped
            : mapped.some((m) => m.id === merged.id)
              ? mapped
              : [...mapped, merged].sort(
                  (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
                );
          return { ...old, messages: nextMessages };
        }
      );
      queryClient.setQueryData<AdminChatSummary[]>(queryKeys.supportChats, (prev) => {
        if (!prev) return prev;
        return prev.map((chat) =>
          chat.id === chatId
            ? {
                ...chat,
                status: 'active',
                lastMessage: {
                  content: serverMsg.content,
                  senderType: 'user',
                  createdAt: serverMsg.createdAt,
                },
                updatedAt: serverMsg.createdAt,
                unreadCount: 0,
              }
            : chat
        );
      });
      void refreshUnreadSupportCount();
    },
    onError: (err, { chatId, tempId }, ctx) => {
      const mk = ctx?.mk ?? messagesQueryKey(chatId);
      if (ctx?.previousMessages) {
        queryClient.setQueryData(mk, ctx.previousMessages);
      } else {
        void queryClient.invalidateQueries({ queryKey: mk });
      }
      queryClient.setQueryData<{ messages: AdminChatMessage[]; total: number; pages: number }>(
        mk,
        (old) => {
          if (!old) return old;
          return {
            ...old,
            messages: old.messages.map((m) =>
              m.id === tempId ? { ...m, sendState: 'failed' } : m
            ),
          };
        }
      );
      Alert.alert('Could not send message', formatPlizApiErrorForUser(err));
    },
  });

  const sendOutgoing = (content: string, file: SupportChatPickedFile | null) => {
    if (!activeChatId || mSendMessage.isPending) return;
    const trimmed = content.trim();
    if (!trimmed && !file) return;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    if (typingIdleTimerRef.current) {
      clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
    emitSupportChatTyping(activeChatId, false);
    setDraft('');
    setPendingAttachment(null);
    setEmojiPickerOpen(false);
    setAttachmentMenuOpen(false);
    mSendMessage.mutate({
      chatId: activeChatId,
      content: trimmed,
      tempId,
      file,
    });
  };

  const onSend = () => {
    sendOutgoing(draft, pendingAttachment);
  };

  const chooseChatAttachment = async (kind: 'image' | 'document') => {
    setAttachmentMenuOpen(false);
    try {
      const file =
        kind === 'image' ? await pickSupportChatImage() : await pickSupportChatDocument();
      if (file) setPendingAttachment(file);
    } catch (error) {
      Alert.alert(
        'Could not attach file',
        error instanceof Error ? error.message : 'Try another file.'
      );
    }
  };

  const onDraftChange = (text: string) => {
    setDraft(text);
    if (!activeChatId) return;
    if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
    emitSupportChatTyping(activeChatId, text.trim().length > 0);
    typingIdleTimerRef.current = setTimeout(() => {
      emitSupportChatTyping(activeChatId, false);
      typingIdleTimerRef.current = null;
    }, 2500);
  };

  const openChat = (chatId: string) => {
    setActiveBroadcast(null);
    setActiveChatId(chatId);
    setReplySentNotice(false);
    queryClient.setQueryData<AdminChatSummary[]>(queryKeys.supportChats, (prev) => {
      if (!prev) return prev;
      return prev.map((chat) => (chat.id === chatId ? { ...chat, unreadCount: 0 } : chat));
    });
  };

  const mStartSupportChat = useMutation({
    mutationFn: (firstMessage?: string) =>
      withUnauthorizedRecovery(signOut, (token) =>
        startUserSupportChat(token, firstMessage?.trim() ? { content: firstMessage.trim() } : undefined)
      ),
    onSuccess: (chat) => {
      queryClient.setQueryData<AdminChatSummary[]>(queryKeys.supportChats, (prev) => {
        const list = prev ?? [];
        const merged: AdminChatSummary = {
          ...chat,
          status: 'active',
          unreadCount: 0,
        };
        if (list.some((c) => c.id === chat.id)) {
          return list.map((c) => (c.id === chat.id ? { ...c, ...merged } : c));
        }
        return [merged, ...list];
      });
      openChat(chat.id);
      void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
    },
    onError: (e) => {
      Alert.alert('Could not start chat', formatPlizApiErrorForUser(e));
    },
  });

  const mReplyBroadcast = useMutation({
    mutationFn: ({
      broadcastId,
      content,
    }: {
      broadcastId: string;
      content: string;
    }) => withUnauthorizedRecovery(signOut, (token) => replyToBroadcast(token, broadcastId, content)),
    onSuccess: (reply, { broadcastId }) => {
      setReplyDraft('');
      setReplySentNotice(true);
      setActiveBroadcast((prev) => {
        if (!prev || prev.id !== broadcastId) return prev;
        const updated: AdminBroadcast = {
          ...prev,
          hasReplied: true,
          myReply: {
            id: reply.id,
            content: reply.content,
            createdAt: reply.createdAt,
          },
        };
        queryClient.setQueryData<AdminBroadcast[]>(broadcastListKey, (rows) => {
          if (!rows) return rows;
          return rows.map((row) => (row.id === broadcastId ? updated : row));
        });
        return updated;
      });
      void refreshUnreadSupportCount();
    },
    onError: (e) => {
      Alert.alert('Could not send reply', formatPlizApiErrorForUser(e));
    },
  });

  const onReplyBroadcast = () => {
    if (!activeBroadcast || !replyDraft.trim() || mReplyBroadcast.isPending) return;
    mReplyBroadcast.mutate({
      broadcastId: activeBroadcast.id,
      content: replyDraft.trim(),
    });
  };

  const backToInbox = () => {
    setActiveChatId(null);
    setActiveBroadcast(null);
    setDraft('');
    setReplyDraft('');
    setReplySentNotice(false);
    setEmojiPickerOpen(false);
    setAttachmentMenuOpen(false);
  };

  const onNotificationBack = fromNotification ? navigateToHome : backToInbox;

  const sending = mSendMessage.isPending || mReplyBroadcast.isPending;

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android' || !fromNotification) {
        return undefined;
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        navigateToHome();
        return true;
      });
      return () => subscription.remove();
    }, [fromNotification])
  );

  if (activeChat) {
    return (
      <Screen
        backgroundColor="#F3F4F6"
        contentStyle={styles.flex}
        includeBottomSafeArea={effectiveBottomSafeArea}
        contentPaddingBottom={0}
      >
        <View style={styles.threadTopBar}>
          <Pressable
            onPress={onNotificationBack}
            style={styles.threadHeaderIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={22} color="#1F2937" />
          </Pressable>
          <View style={styles.threadHeaderCenter}>
            <SupportAvatar
              name={activeChat.admin.name}
              size={48}
              showOnlineDot={Boolean(activeChat.admin.isOnline)}
            />
            <View style={styles.threadHeaderTextBlock}>
              <View style={styles.threadHeaderTitleRow}>
                <Text style={styles.threadHeaderTitle} numberOfLines={1}>
                  {activeChat.admin.name}
                </Text>
                <View style={styles.supportBadge}>
                  <Ionicons name="shield-checkmark" size={12} color={ACCENT} />
                </View>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.flex, keyboardInset > 0 && { paddingBottom: keyboardInset }]}>
          {messagesLoading ? (
            <View style={[styles.flex, styles.threadScrollBg]}>
              <ChatMessageSkeleton />
            </View>
          ) : (
            <ScrollView
              ref={scrollRef}
              style={[styles.flex, styles.threadScrollBg]}
              contentContainerStyle={styles.threadContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              showsHorizontalScrollIndicator={false}
            >
              {messages.length === 0 ? (
                <View style={styles.threadEmpty}>
                  <SupportAvatar name={activeChat.admin.name} size={56} />
                  <Text style={styles.threadEmptyTitle}>Say hello to {activeChat.admin.name}</Text>
                  <Text style={styles.threadEmptyBody}>
                    This is a direct support conversation with the Plz team.
                  </Text>
                </View>
              ) : (
                threadListItems.map((item) => {
                  if (item.type === 'divider') {
                    return (
                      <View key={item.key} style={styles.dayDividerRow}>
                        <View style={styles.dayDividerPill}>
                          <Text style={styles.dayDividerText}>{item.label}</Text>
                        </View>
                      </View>
                    );
                  }
                  if (item.type === 'system_resolved') {
                    return (
                      <View key={item.key} style={styles.systemResolvedRow}>
                        <View style={styles.systemResolvedPill}>
                          <Ionicons
                            name={activeChat.closeReason === 'inactivity' ? 'time-outline' : 'checkmark-circle'}
                            size={17}
                            color={ACCENT}
                          />
                          <Text style={styles.systemResolvedText}>
                            {activeChat.closeReason === 'inactivity'
                              ? 'This chat was closed due to inactivity'
                              : `${activeChat.admin.name} marked this chat as resolved`}
                          </Text>
                        </View>
                      </View>
                    );
                  }
                  const message = item.message;
                  const mine = message.senderType === 'user';
                  const failed = mine && message.sendState === 'failed';
                  if (mine && message.attachment && message.sendState === 'sending') {
                    return (
                      <View key={item.key} style={[styles.messageRow, styles.messageRowMine]}>
                        <View style={styles.messageAvatarSpacer} />
                        <SendingAttachmentBubble
                          fileName={message.attachment.fileName || 'Attachment'}
                          imageUri={
                            message.attachment.kind === 'image' ? message.attachment.url : null
                          }
                          caption={message.content.trim() || undefined}
                        />
                      </View>
                    );
                  }
                  return (
                    <View
                      key={item.key}
                      style={[styles.messageRow, mine ? styles.messageRowMine : styles.messageRowTheirs]}
                    >
                      {!mine ? <SupportAvatar name={message.senderName} size={28} /> : <View style={styles.messageAvatarSpacer} />}
                      <View style={[styles.messageColumn, mine ? styles.messageColumnMine : styles.messageColumnTheirs]}>
                        <View
                          style={[styles.messageBubble, mine ? styles.messageBubbleMine : styles.messageBubbleTheirs]}
                        >
                          {message.replyTo ? (
                            <View style={styles.messageReplyQuote}>
                              <Text
                                style={[styles.messageReplyLabel, mine && styles.messageReplyLabelMine]}
                                numberOfLines={1}
                              >
                                Replying to {message.replyTo.senderName}
                              </Text>
                              <Text
                                style={[styles.messageReplySnippet, mine && styles.messageReplySnippetMine]}
                                numberOfLines={3}
                              >
                                {message.replyTo.contentSnippet}
                              </Text>
                            </View>
                          ) : null}
                          {message.attachment?.kind === 'image' && message.attachment.url ? (
                            <Pressable
                              onPress={() =>
                                setOpenAttachment({
                                  kind: 'image',
                                  fileName: message.attachment!.fileName || 'Photo',
                                  mimeType: message.attachment!.mimeType,
                                  url: message.attachment!.url!,
                                })
                              }
                              accessibilityRole="imagebutton"
                              accessibilityLabel="Open image"
                            >
                              <Image
                                source={{ uri: message.attachment.url }}
                                style={styles.messageAttachmentImage}
                                contentFit="cover"
                              />
                            </Pressable>
                          ) : null}
                          {message.attachment?.kind === 'document' && message.attachment.url ? (
                            <Pressable
                              onPress={() =>
                                setOpenAttachment({
                                  kind: 'document',
                                  fileName: message.attachment!.fileName || 'Document',
                                  mimeType: message.attachment!.mimeType,
                                  url: message.attachment!.url!,
                                })
                              }
                              accessibilityRole="button"
                              accessibilityLabel="Open document"
                            >
                              <Text style={[styles.messageAttachmentDoc, mine && styles.messageAttachmentDocMine]}>
                                {message.attachment.fileName}
                              </Text>
                            </Pressable>
                          ) : null}
                          {message.content ? (
                            <Text style={[styles.messageBody, mine && styles.messageBodyMine]}>
                              {message.content}
                            </Text>
                          ) : null}
                        </View>
                        <View style={[styles.messageMetaRow, mine && styles.messageMetaRowMine]}>
                          <Text style={styles.messageTime}>
                            {formatMessageTime(message.createdAt)}
                            {message.editedAt ? ' · Edited' : ''}
                          </Text>
                          {mine && !failed && message.sendState !== 'sending' ? (
                            <>
                              {message.readAt ? (
                                <Ionicons
                                  name="checkmark-done"
                                  size={15}
                                  color={ACCENT}
                                  accessibilityLabel="Read"
                                />
                              ) : (
                                <Text style={styles.deliveryLabel}>
                                  {userMessageDeliveryLabel(message)}
                                </Text>
                              )}
                            </>
                          ) : null}
                          {failed ? (
                            <Pressable
                              onPress={() => {
                                if (!activeChatId || mSendMessage.isPending) return;
                                const content = message.content.trim();
                                const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
                                const mk = messagesQueryKey(activeChatId);
                                queryClient.setQueryData<{
                                  messages: AdminChatMessage[];
                                  total: number;
                                  pages: number;
                                }>(mk, (old) => {
                                  if (!old) return old;
                                  return {
                                    ...old,
                                    messages: old.messages.filter((m) => m.id !== message.id),
                                  };
                                });
                                mSendMessage.mutate({
                                  chatId: activeChatId,
                                  content,
                                  tempId,
                                });
                              }}
                              accessibilityLabel="Retry sending message"
                            >
                              <Text style={styles.retryLabel}>Not sent · Retry</Text>
                            </Pressable>
                          ) : mine && message.sendState === 'sending' ? (
                            <Text style={styles.sendingLabel}>Sending…</Text>
                          ) : null}
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}

          {typingIndicatorQ.data?.typing && !chatIsResolved ? (
            <View style={styles.typingRow}>
              <Text style={styles.typingText}>Support is typing…</Text>
            </View>
          ) : null}

          {chatIsResolved ? (
            <View style={styles.resolvedFooter}>
              <Pressable
                onPress={() => mStartSupportChat.mutate(undefined)}
                disabled={mStartSupportChat.isPending}
                accessibilityRole="button"
                accessibilityLabel="Start a new chat"
              >
                <LinearGradient
                  colors={['#2B8AEB', '#1F4F8F']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.startNewChatGradientBtn, mStartSupportChat.isPending && styles.startNewChatGradientBtnDisabled]}
                >
                  {mStartSupportChat.isPending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <View style={styles.startNewChatIconCircle}>
                        <Ionicons name="add" size={20} color={ACCENT} />
                      </View>
                      <Text style={styles.startNewChatGradientBtnText}>Start a new chat</Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            </View>
          ) : (
            <View style={styles.composerWrap}>
              {emojiPickerOpen ? (
                <View style={styles.emojiPicker}>
                  {CHAT_EMOJIS.map((emoji) => (
                    <Pressable
                      key={emoji}
                      style={styles.emojiOption}
                      onPress={() => {
                        onDraftChange(`${draft}${emoji}`);
                        setEmojiPickerOpen(false);
                      }}
                      accessibilityLabel={`Add ${emoji} emoji`}
                    >
                      <Text style={styles.emojiOptionText}>{emoji}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {pendingAttachment ? (
                <View style={styles.composerPreview}>
                  {pendingAttachment.mimeType.startsWith('image/') ? (
                    <View style={styles.composerPreviewImageWrap}>
                      <Image
                        source={{ uri: pendingAttachment.uri }}
                        style={styles.composerPreviewImage}
                        contentFit="cover"
                      />
                      <Pressable
                        style={styles.composerPreviewRemove}
                        onPress={() => setPendingAttachment(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Remove attachment"
                        hitSlop={6}
                      >
                        <Ionicons name="close" size={11} color="#FFFFFF" />
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.composerPreviewDoc}>
                      <View style={styles.composerPreviewDocIcon}>
                        <Ionicons name="document-text" size={18} color={ACCENT} />
                      </View>
                      <Text style={styles.composerPreviewDocName} numberOfLines={1}>
                        {pendingAttachment.name}
                      </Text>
                      <Pressable
                        onPress={() => setPendingAttachment(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Remove attachment"
                        hitSlop={8}
                      >
                        <Ionicons name="close-circle" size={20} color={SLATE_500} />
                      </Pressable>
                    </View>
                  )}
                </View>
              ) : null}
              <View style={styles.composerRow}>
                <View style={styles.composerAttachSlot}>
                  {attachmentBubbleVisible ? (
                    <Animated.View
                      pointerEvents={attachmentMenuOpen ? 'auto' : 'none'}
                      style={[
                        styles.attachmentBubble,
                        {
                          opacity: attachmentBubble,
                          transform: [
                            { translateY: 28 },
                            { scale: attachmentBubble },
                            { translateY: -28 },
                          ],
                        },
                      ]}
                    >
                      <Pressable
                        style={styles.attachmentBubbleIcon}
                        onPress={() => void chooseChatAttachment('image')}
                        accessibilityRole="button"
                        accessibilityLabel="Attach image"
                      >
                        <Ionicons name="image-outline" size={22} color={ACCENT} />
                      </Pressable>
                      <Pressable
                        style={styles.attachmentBubbleIcon}
                        onPress={() => void chooseChatAttachment('document')}
                        accessibilityRole="button"
                        accessibilityLabel="Attach document"
                      >
                        <Ionicons name="document-text-outline" size={22} color={ACCENT} />
                      </Pressable>
                      <View style={styles.attachmentBubbleTail} />
                    </Animated.View>
                  ) : null}
                  <Pressable
                    style={styles.composerActionBtn}
                    onPress={() => {
                      setEmojiPickerOpen(false);
                      setAttachmentMenuOpen((open) => !open);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Add image or document"
                    accessibilityState={{ expanded: attachmentMenuOpen }}
                  >
                    <Ionicons name="add" size={28} color={ACCENT} />
                  </Pressable>
                </View>
                <View style={styles.composerField}>
                  <TextInput
                    style={styles.composerInput}
                    value={draft}
                    onChangeText={onDraftChange}
                    placeholder="Write a message…"
                    placeholderTextColor="#9CA3AF"
                    editable={!sending}
                    multiline
                    maxLength={5000}
                  />
                  <Pressable
                    style={styles.emojiButton}
                    onPress={() => {
                      setAttachmentMenuOpen(false);
                      setEmojiPickerOpen((open) => !open);
                    }}
                    accessibilityLabel="Add an emoji"
                    accessibilityState={{ expanded: emojiPickerOpen }}
                  >
                    <Ionicons
                      name={emojiPickerOpen ? 'happy' : 'happy-outline'}
                      size={23}
                      color={emojiPickerOpen ? ACCENT : SLATE_500}
                    />
                  </Pressable>
                </View>
                <Pressable
                    style={[
                      styles.sendBtn,
                      ((!draft.trim() && !pendingAttachment) || sending) && styles.sendBtnDisabled,
                    ]}
                    onPress={() => void onSend()}
                    disabled={(!draft.trim() && !pendingAttachment) || sending}
                    accessibilityLabel="Send message"
                  >
                    {sending ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="send" size={18} color="#FFFFFF" />
                    )}
                  </Pressable>
              </View>
            </View>
          )}
        </View>
        <ChatAttachmentViewer attachment={openAttachment} onClose={() => setOpenAttachment(null)} />
      </Screen>
    );
  }

  if (activeBroadcast) {
    return (
      <Screen
        backgroundColor="#FFFFFF"
        contentStyle={styles.flex}
        includeBottomSafeArea={effectiveBottomSafeArea}
        contentPaddingBottom={0}
      >
        <AppHeaderTitleRow
          title={activeBroadcast.title}
          subtitle={activeBroadcast.hasReplied ? 'Announcement · You replied' : 'Announcement · Tap below to reply'}
          onPressBack={onNotificationBack}
          backIconColor="#1F2937"
          showNotification={false}
          marginBottom={12}
        />

        <View style={[styles.flex, keyboardInset > 0 && { paddingBottom: keyboardInset }]}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.broadcastContent}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
          >
            <View style={styles.broadcastCard}>
              <View style={styles.broadcastMetaRow}>
                <SupportAvatar name={activeBroadcast.adminName} variant="announcement" size={40} />
                <View style={styles.broadcastMetaText}>
                  <Text style={styles.broadcastFrom}>{activeBroadcast.adminName}</Text>
                  <Text style={styles.broadcastWhen}>{formatInboxTime(activeBroadcast.createdAt)}</Text>
                </View>
              </View>
              <Text style={styles.broadcastBody}>{activeBroadcast.content}</Text>
            </View>

            {activeBroadcast.myReply ? (
              <View style={styles.myReplyCard}>
                <Text style={styles.myReplyLabel}>Your reply</Text>
                <Text style={styles.myReplyBody}>{activeBroadcast.myReply.content}</Text>
                <Text style={styles.myReplyTime}>
                  {formatMessageTime(activeBroadcast.myReply.createdAt)}
                </Text>
              </View>
            ) : (
              <Text style={styles.broadcastReplyHint}>
                Have feedback or a question? Send a reply below — the Plz team will see it.
              </Text>
            )}

            {replySentNotice ? (
              <Text style={styles.replySentNotice}>Reply sent. Support will see your response.</Text>
            ) : null}
          </ScrollView>

          <View style={styles.composerWrap}>
            <View style={styles.composer}>
              <TextInput
                style={styles.composerInput}
                value={replyDraft}
                onChangeText={setReplyDraft}
                placeholder="Reply to this announcement…"
                placeholderTextColor="#9CA3AF"
                editable={!sending}
                multiline
                maxLength={2000}
              />
              <Pressable
                style={[styles.sendBtn, (!replyDraft.trim() || sending) && styles.sendBtnDisabled]}
                onPress={() => void onReplyBroadcast()}
                disabled={!replyDraft.trim() || sending}
                accessibilityLabel="Send reply"
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="send" size={18} color="#FFFFFF" />
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Screen>
    );
  }

  const inboxHeader = (
    <View style={styles.hubHeaderBlock}>
      <SupportHubHero onStartChat={() => mStartSupportChat.mutate(undefined)} busy={mStartSupportChat.isPending} />
      <SegmentedInboxTabs
        active={filter}
        onChange={changeInboxFilter}
        onFilterPress={() => setFilterDropdownOpen(true)}
        onFilterClose={() => setFilterDropdownOpen(false)}
        filterOpen={filterDropdownOpen}
        onFilterSelect={(next) => {
          setChatListFilter(next);
          setFilterDropdownOpen(false);
        }}
        onClearFilter={() => {
          setChatListFilter('active');
          setFilterDropdownOpen(false);
        }}
        chatFilter={chatListFilter}
        chatsUnreadCount={unreadChatConversations}
        announcementsUnreadCount={unreadBroadcastCount}
      />
    </View>
  );

  return (
    <Screen
      backgroundColor={BG_PAGE}
      contentStyle={styles.flex}
      includeBottomSafeArea={effectiveBottomSafeArea}
      contentPaddingBottom={0}
    >
      <AppHeaderTitleRow
        title="Plz Support"
        subtitle="Help & chats"
        onPressBack={fromNotification ? navigateToHome : undefined}
        showBack={fromNotification || showInboxBack}
        backIconColor={SLATE_900}
        backButtonVariant="pill"
        titleStyle={styles.hubHeaderTitle}
        subtitleStyle={styles.hubHeaderSubtitle}
        showNotification={false}
        marginBottom={16}
      />

      {unreadChatConversations > 0 || unreadBroadcastCount > 0 ? (
        <Text style={styles.unreadHint}>
          {[
            unreadChatConversations > 0
              ? `${totalUnreadMessageCount} unread message${totalUnreadMessageCount === 1 ? '' : 's'} · ${unreadChatConversations} chat${unreadChatConversations === 1 ? '' : 's'}`
              : null,
            unreadBroadcastCount > 0
              ? `${unreadBroadcastCount} new announcement${unreadBroadcastCount === 1 ? '' : 's'}`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      ) : null}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={ACCENT} />
        </View>
      ) : (
        <FlatList
          data={inboxItems}
          style={[styles.listCard, !includeBottomSafeArea && styles.tabListCard]}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) =>
            item.kind === 'chat' ? `chat-${item.chat.id}` : `broadcast-${item.broadcast.id}`
          }
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={ACCENT} />
          }
          ListHeaderComponent={inboxHeader}
          contentContainerStyle={inboxItems.length === 0 ? styles.listEmpty : styles.listContent}
          ListEmptyComponent={
            <Animated.View style={[styles.emptyWrap, inboxTransitionStyle]}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="chatbubbles-outline" size={36} color={ACCENT} />
              </View>
              <Text style={styles.emptyTitle}>{startSupportLabel}</Text>
              <Text style={styles.emptyBody}>{startSupportBody}</Text>
              {showStartSupportCta ? (
                <Pressable
                  style={({ pressed }) => [styles.startChatBtn, pressed && styles.startChatBtnPressed]}
                  onPress={() => mStartSupportChat.mutate(undefined)}
                  disabled={mStartSupportChat.isPending}
                  accessibilityRole="button"
                  accessibilityLabel="Start a new chat"
                >
                  {mStartSupportChat.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="chatbubbles-outline" size={18} color="#FFFFFF" />
                      <Text style={styles.startChatBtnText}>Start a new chat</Text>
                    </>
                  )}
                </Pressable>
              ) : null}
            </Animated.View>
          }
          renderItem={({ item, index }) => {
            const isLast = index === inboxItems.length - 1;
            if (item.kind === 'chat') {
              const previewText = chatPreview(item.chat);
              const timeLabel = formatInboxTime(
                item.chat.lastMessage?.createdAt ?? item.chat.updatedAt
              );
              const unreadCount = item.chat.unreadCount ?? 0;
              const last = item.chat.lastMessage ?? item.chat.messages?.[item.chat.messages.length - 1];
              const showReadReceipt =
                unreadCount === 0 && last?.senderType === 'user' && item.chat.status !== 'closed';

              return (
                <Animated.View style={inboxTransitionStyle}>
                <HubInboxRow
                  title={item.chat.admin.name}
                  preview={previewText}
                  timeLabel={timeLabel}
                  unreadCount={unreadCount}
                  avatarName={item.chat.admin.name}
                  showReadReceipt={showReadReceipt}
                  isLast={isLast}
                  onPress={() => openChat(item.chat.id)}
                />
                </Animated.View>
              );
            }

            const previewText =
              item.broadcast.isUnread
                ? 'New announcement — tap to read and reply'
                : item.broadcast.hasReplied
                  ? `You: ${item.broadcast.myReply?.content ?? 'Replied'}`
                  : item.broadcast.content;

            return (
              <Animated.View style={inboxTransitionStyle}>
              <HubInboxRow
                title={item.broadcast.title}
                preview={previewText}
                timeLabel={formatInboxTime(item.broadcast.createdAt)}
                unreadCount={item.broadcast.isUnread ? 1 : 0}
                topicChip={broadcastTopicChip(item.broadcast)}
                avatarName={item.broadcast.adminName}
                avatarVariant="announcement"
                showReadReceipt={!item.broadcast.isUnread && item.broadcast.hasReplied}
                isLast={isLast}
                onPress={() => openBroadcast(item.broadcast)}
              />
              </Animated.View>
            );
          }}
        />
      )}
    </Screen>
  );
}

export default function AdminMessagesRoute() {
  return <AdminMessagesScreen />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  supportAvatarWrap: {
    position: 'relative',
  },
  supportAvatarOnlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  threadTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  threadHeaderIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadHeaderCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 4,
    minWidth: 0,
  },
  threadHeaderTextBlock: {
    flex: 1,
    minWidth: 0,
  },
  threadHeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  threadHeaderTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: SLATE_900,
    flexShrink: 1,
  },
  threadHeaderSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: SLATE_500,
  },
  threadScrollBg: {
    backgroundColor: '#F3F4F6',
  },
  dayDividerRow: {
    alignItems: 'center',
    marginVertical: 14,
  },
  dayDividerPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
  },
  dayDividerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B7280',
  },
  systemResolvedRow: {
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  systemResolvedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '92%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  systemResolvedText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#1D4ED8',
    lineHeight: 18,
  },
  resolvedFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 8 : 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
  },
  startNewChatGradientBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 999,
  },
  startNewChatGradientBtnDisabled: {
    opacity: 0.65,
  },
  startNewChatIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startNewChatGradientBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  hubHeaderTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: SLATE_900,
  },
  hubHeaderSubtitle: {
    fontSize: 14,
    fontWeight: '500',
    color: SLATE_500,
  },
  hubHeaderBlock: {
    marginBottom: 12,
    gap: 16,
  },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  heroIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroOnlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    justifyContent: 'flex-end',
  },
  heroOnlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#34D399',
  },
  heroOnlineText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.92)',
  },
  heroHeadline: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 8,
    lineHeight: 26,
  },
  heroSub: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.85)',
    lineHeight: 21,
    marginBottom: 16,
  },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  heroCtaText: {
    fontSize: 15,
    fontWeight: '700',
    color: ACCENT,
  },
  segmentOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    position: 'relative',
    zIndex: 20,
  },
  segmentPill: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: SLATE_200,
    padding: 4,
    gap: 4,
    overflow: 'hidden',
  },
  segmentSlidingIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
  },
  segmentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 999,
    zIndex: 1,
  },
  segmentItemActive: {
    backgroundColor: 'transparent',
  },
  chatSegmentItem: {
    flex: 42,
  },
  announcementSegmentItem: {
    flex: 58,
    paddingHorizontal: 14,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: SLATE_500,
  },
  segmentLabelActive: {
    color: SLATE_900,
  },
  segmentCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentCountOn: {
    backgroundColor: ACCENT,
  },
  segmentCountOff: {
    backgroundColor: '#F1F3F6',
  },
  segmentCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: SLATE_500,
  },
  segmentCountTextOn: {
    color: '#FFFFFF',
  },
  segmentFilterBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: SLATE_200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentFilterBtnActive: {
    borderColor: ACCENT,
    backgroundColor: '#EFF6FF',
  },
  filterCountBadge: {
    position: 'absolute',
    top: -4,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  segmentFilterSpacer: {
    width: 44,
    height: 44,
  },
  dropdownLayer: {
    flex: 1,
  },
  filterDropdown: {
    position: 'absolute',
    width: 292,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SLATE_200,
    padding: 8,
    zIndex: 100,
    elevation: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
  },
  filterDropdownTitle: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
    fontSize: 13,
    fontWeight: '700',
    color: SLATE_500,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  filterDropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  filterDropdownOptionSelected: {
    backgroundColor: '#EFF6FF',
  },
  filterOptionCopy: {
    flex: 1,
    minWidth: 0,
  },
  filterOptionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: SLATE_900,
  },
  filterOptionLabelSelected: {
    color: ACCENT,
  },
  filterOptionDescription: {
    marginTop: 2,
    fontSize: 11,
    color: SLATE_500,
  },
  clearFilterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 6,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: SLATE_200,
  },
  clearFilterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
  },
  unreadHint: {
    fontSize: 13,
    color: ACCENT,
    fontWeight: '600',
    marginBottom: 8,
  },
  listContent: {
    paddingBottom: 24,
  },
  listEmpty: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  listCard: {
    overflow: 'hidden',
    marginBottom: 16,
  },
  tabListCard: {
    marginBottom: 0,
  },
  hubRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  hubRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  hubRowPressed: {
    backgroundColor: '#F9FAFB',
  },
  hubRowMain: {
    flex: 1,
    minWidth: 0,
  },
  hubRowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  hubTitle: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    color: SLATE_900,
  },
  hubTitleUnread: {
    fontWeight: '800',
  },
  hubTopicChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 6,
    maxWidth: '100%',
  },
  hubTopicChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  hubPreview: {
    fontSize: 14,
    lineHeight: 19,
  },
  hubPreviewUnread: {
    color: SLATE_900,
    fontWeight: '600',
  },
  hubPreviewRead: {
    color: SLATE_500,
    fontWeight: '500',
  },
  hubRowMeta: {
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 2,
  },
  hubTime: {
    fontSize: 12,
    fontWeight: '500',
  },
  hubTimeUnread: {
    color: ACCENT,
  },
  hubTimeRead: {
    color: SLATE_500,
  },
  hubUnreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT,
  },
  hubUnreadBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 21,
  },
  startChatBtn: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: ACCENT,
    minWidth: 200,
  },
  startChatBtnPressed: {
    opacity: 0.88,
  },
  startChatBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  threadContent: {
    paddingVertical: 12,
    paddingBottom: 16,
    paddingHorizontal: 12,
    flexGrow: 1,
  },
  threadEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingTop: 48,
    gap: 8,
  },
  threadEmptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginTop: 8,
  },
  threadEmptyBody: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  messageRowTheirs: {
    justifyContent: 'flex-start',
  },
  messageAvatarSpacer: {
    width: 28,
  },
  messageColumn: {
    maxWidth: '78%',
  },
  messageColumnMine: {
    alignItems: 'flex-end',
  },
  messageColumnTheirs: {
    alignItems: 'flex-start',
  },
  messageReplyQuote: {
    marginBottom: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: ACCENT,
    backgroundColor: 'rgba(43, 138, 235, 0.08)',
  },
  messageReplyLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: SLATE_500,
    marginBottom: 2,
  },
  messageReplyLabelMine: {
    color: 'rgba(255,255,255,0.85)',
  },
  messageReplySnippet: {
    fontSize: 12,
    color: '#374151',
    lineHeight: 16,
  },
  messageReplySnippetMine: {
    color: 'rgba(255,255,255,0.92)',
  },
  messageBubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  messageBubbleMine: {
    backgroundColor: ACCENT,
    borderBottomRightRadius: 6,
  },
  messageBubbleTheirs: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDE2E8',
    borderBottomLeftRadius: 6,
  },
  messageAttachmentImage: {
    width: 220,
    height: 160,
    borderRadius: 12,
    marginBottom: 6,
  },
  messageAttachmentDoc: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
    color: SLATE_900,
    marginBottom: 6,
  },
  messageAttachmentDocMine: {
    color: '#FFFFFF',
  },
  uploadWrap: {
    alignItems: 'flex-end',
    maxWidth: 292,
  },
  uploadBubble: {
    maxWidth: 292,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 6,
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 6,
    gap: 6,
    alignItems: 'center',
  },
  uploadMedia: {
    width: 200,
    height: 130,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#9DB8D8',
  },
  uploadScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15,23,42,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBadge: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadPhoto: {
    position: 'absolute',
    top: 5,
    left: 5,
  },
  uploadCaption: {
    width: 192,
    fontSize: 12.5,
    lineHeight: 18.75,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  uploadMessage: {
    width: 192,
    fontSize: 15,
    lineHeight: 21,
    color: '#FFFFFF',
  },
  uploadSending: {
    marginTop: 4,
    fontSize: 11,
    color: '#64748B',
  },
  composerPreview: {
    marginBottom: 8,
    paddingLeft: 2,
  },
  composerPreviewImageWrap: {
    width: 48,
    height: 48,
  },
  composerPreviewImage: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#EDEDED',
  },
  composerPreviewRemove: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111827',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  composerPreviewDoc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 2,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  composerPreviewDocIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
  },
  composerPreviewDocName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: SLATE_900,
  },
  messageBody: {
    fontSize: 15,
    color: '#111827',
    lineHeight: 21,
  },
  messageBodyMine: {
    color: '#FFFFFF',
  },
  messageTime: {
    fontSize: 11,
    color: '#6B7280',
  },
  messageMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  messageMetaRowMine: {
    justifyContent: 'flex-end',
  },
  retryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#DC2626',
    textDecorationLine: 'underline',
  },
  sendingLabel: {
    fontSize: 11,
    color: '#6B7280',
  },
  deliveryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: ACCENT,
  },
  typingRow: {
    paddingHorizontal: 8,
    paddingBottom: 6,
  },
  typingText: {
    fontSize: 13,
    fontStyle: 'italic',
    color: SLATE_500,
  },
  composerWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
    paddingHorizontal: 6,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 4 : 10,
    overflow: 'visible',
  },
  composerAttachSlot: {
    width: 42,
    height: 42,
    overflow: 'visible',
  },
  attachmentBubble: {
    position: 'absolute',
    left: 0,
    bottom: 50,
    zIndex: 20,
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 8,
  },
  attachmentBubbleIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
  },
  attachmentBubbleTail: {
    position: 'absolute',
    left: 15,
    bottom: -6,
    width: 12,
    height: 12,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
    transform: [{ rotate: '45deg' }],
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 7,
    overflow: 'visible',
  },
  composerActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EDEDED',
  },
  composerField: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: '#EDEDED',
    borderRadius: 22,
    paddingLeft: 14,
    paddingRight: 5,
    paddingVertical: 4,
  },
  emojiButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  emojiOption: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  emojiOptionText: {
    fontSize: 22,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: '#F3F4F6',
    borderRadius: 24,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 48,
  },
  composerInput: {
    flex: 1,
    fontSize: 16,
    color: '#111827',
    maxHeight: 120,
    paddingVertical: Platform.OS === 'ios' ? 8 : 6,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  broadcastContent: {
    paddingBottom: 16,
    flexGrow: 1,
  },
  broadcastCard: {
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
  },
  broadcastMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  broadcastMetaText: {
    flex: 1,
  },
  broadcastFrom: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  broadcastWhen: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
  },
  broadcastBody: {
    fontSize: 15,
    color: '#374151',
    lineHeight: 22,
  },
  broadcastReplyHint: {
    marginTop: 16,
    fontSize: 14,
    color: '#6B7280',
    lineHeight: 20,
  },
  myReplyCard: {
    marginTop: 16,
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    padding: 14,
  },
  myReplyLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  myReplyBody: {
    fontSize: 15,
    color: '#111827',
    lineHeight: 21,
  },
  myReplyTime: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 8,
    alignSelf: 'flex-end',
  },
  replySentNotice: {
    marginTop: 12,
    fontSize: 13,
    color: '#059669',
    fontWeight: '600',
  },
});
