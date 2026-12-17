import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Dimensions, Modal, Platform, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';

import { Text } from '@/components/Text';
import { REQUEST_CATEGORIES } from '@/constants/categories';
import CancelMenuIcon from '@/assets/icons/activity-menu/cancel.svg';
import FulfilledMenuIcon from '@/assets/icons/activity-menu/fulfilled.svg';
import ShareIcon from '@/assets/icons/owner-request/share.svg';

import type { ActivityRequest, ActivityRequestStatus } from '@/lib/types/activity';

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

const CATEGORY_TONE: Record<string, { bg: string; icon: string }> = {
  education: { bg: '#FDEBD7', icon: '#C05621' },
  rent: { bg: '#E6F0FF', icon: '#2B7FE0' },
  food: { bg: '#EDE7F6', icon: '#6D28D9' },
  health: { bg: '#FDE8E8', icon: '#EF4444' },
  family: { bg: '#FDEBD7', icon: '#B45309' },
  transport: { bg: '#FDE8E8', icon: '#EF4444' },
  work: { bg: '#E6F0FF', icon: '#2B7FE0' },
  help: { bg: '#EDE7F6', icon: '#6D28D9' },
};

type StatusVisual = {
  label: string;
  bg: string;
  text: string;
  radius: number;
  padX?: number;
  weight?: '600' | '700';
  icon?: 'checkmark' | 'close';
};

const STATUS_CONFIG: Record<ActivityRequestStatus, StatusVisual> = {
  active: { label: 'Active', bg: '#E6F0FF', text: '#2B7FE0', radius: 9, padX: 11, weight: '600' },
  pending: { label: 'Pending approval', bg: '#FFF1BF', text: '#7A3E00', radius: 999 },
  funded: { label: 'Fulfilled', bg: '#EDE9FE', text: '#2B7FE0', radius: 999, icon: 'checkmark' },
  cancelled: { label: 'Cancelled', bg: '#EDEFF3', text: '#64748B', radius: 999, icon: 'close' },
  rejected: { label: 'Rejected', bg: '#FDECEC', text: '#EF4444', radius: 999, icon: 'close' },
  expired: { label: 'Expired', bg: '#EDEFF3', text: '#64748B', radius: 999 },
  withdrawn: { label: 'Fulfilled', bg: '#EDE9FE', text: '#2B7FE0', radius: 999, icon: 'checkmark' },
  flagged: { label: 'Under review', bg: '#FFF1BF', text: '#7A3E00', radius: 999 },
};

export interface ActivityRequestCardProps {
  request: ActivityRequest;
  onPress?: () => void;
  /**
   * When set, navigation is handled by the parent.
   * The default `Link` to request detail is not used.
   */
  onRequestPress?: (request: ActivityRequest) => void;
  onShare?: (request: ActivityRequest) => void;
  onMarkFulfilled?: (request: ActivityRequest) => void;
  onCancelRequest?: (request: ActivityRequest) => void;
}

type MenuAnchor = { x: number; y: number; width: number; height: number };

function menuAvailability(request: ActivityRequest) {
  const ended =
    request.status === 'expired' ||
    request.status === 'withdrawn' ||
    request.status === 'funded' ||
    request.status === 'cancelled' ||
    request.status === 'rejected';
  const blockedShare = request.begStatus === 'cancelled' || request.begStatus === 'rejected' || request.begStatus === 'deleted';
  return {
    share: request.approved && !blockedShare,
    fulfill: request.approved && !ended,
    cancel: request.status === 'active' || request.status === 'pending',
  };
}

export function ActivityRequestCard({
  request,
  onPress,
  onRequestPress,
  onShare,
  onMarkFulfilled,
  onCancelRequest,
}: ActivityRequestCardProps) {
  const { id, title, timeAgo, status, amount, amountRaised, categoryId, categoryLabel, icon } = request;
  const config = STATUS_CONFIG[status];
  const tone = CATEGORY_TONE[categoryId] ?? { bg: '#F2F4F7', icon: '#667085' };
  const categoryName =
    categoryLabel?.trim() ||
    REQUEST_CATEGORIES.find((category) => category.id === categoryId)?.label ||
    'Help';
  const goal = Math.max(0, amount);
  const raised = Math.max(0, amountRaised);
  const progress = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
  const amountLabel =
    status === 'rejected' ? formatNaira(goal || raised) : `${formatNaira(raised)} of ${formatNaira(goal)}`;
  const actions = menuAvailability(request);
  const kebabRef = useRef<View>(null);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);

  const openMenu = () => {
    kebabRef.current?.measureInWindow((x, y, width, height) => {
      setMenuAnchor({ x, y, width, height });
    });
  };

  const closeMenu = () => setMenuAnchor(null);

  const runMenuAction = (enabled: boolean, action?: (request: ActivityRequest) => void) => {
    if (!enabled || !action) return;
    closeMenu();
    action(request);
  };

  const shareFromMenu = () => {
    if (!actions.share || !onShare) return;
    const share = onShare;
    if (Platform.OS === 'web') {
      share(request);
      closeMenu();
      return;
    }
    closeMenu();
    setTimeout(() => share(request), 350);
  };

  const card = (
    <TouchableOpacity
      activeOpacity={0.7}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${categoryName}, ${config.label}, ${amountLabel}`}
      onPress={
        onRequestPress
          ? () => {
              onPress?.();
              onRequestPress(request);
            }
          : onPress
      }
    >
      <View style={[styles.iconWrap, { backgroundColor: tone.bg }]}>
        <Ionicons name={icon} size={18} color={tone.icon} />
      </View>
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Pressable
            ref={kebabRef}
            style={styles.kebab}
            onPress={openMenu}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Actions for ${title}`}
          >
            <View style={styles.kebabDot} />
            <View style={styles.kebabDot} />
            <View style={styles.kebabDot} />
          </Pressable>
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {categoryName} · {timeAgo}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress}%` }]} />
        </View>
        <View style={styles.footer}>
          <Text style={styles.amount}>{amountLabel}</Text>
          <View
            style={[
              styles.pill,
              {
                backgroundColor: config.bg,
                borderRadius: config.radius,
                paddingHorizontal: config.padX ?? 8,
              },
            ]}
          >
            {config.icon ? (
              <Ionicons name={config.icon} size={config.icon === 'close' ? 10 : 13} color={config.text} />
            ) : null}
            <Text style={[styles.pillText, { color: config.text, fontWeight: config.weight ?? '700' }]}>
              {config.label}
            </Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );

  const menu = (
    <RequestActionsMenu
      anchor={menuAnchor}
      actions={actions}
      onClose={closeMenu}
      onShare={shareFromMenu}
      onMarkFulfilled={() => runMenuAction(actions.fulfill, onMarkFulfilled)}
      onCancel={() => runMenuAction(actions.cancel, onCancelRequest)}
    />
  );

  if (onRequestPress) {
    return (
      <>
        {card}
        {menu}
      </>
    );
  }

  return (
    <>
      <Link href={{ pathname: '/(tabs)/request/[id]', params: { id } }} asChild push>
        {card}
      </Link>
      {menu}
    </>
  );
}

function RequestActionsMenu({
  anchor,
  actions,
  onClose,
  onShare,
  onMarkFulfilled,
  onCancel,
}: {
  anchor: MenuAnchor | null;
  actions: { share: boolean; fulfill: boolean; cancel: boolean };
  onClose: () => void;
  onShare: () => void;
  onMarkFulfilled: () => void;
  onCancel: () => void;
}) {
  if (!anchor) return null;
  const screen = Dimensions.get('window');
  const menuHeight = 146;
  const menuWidth = 230;
  let top = anchor.y + anchor.height + 4;
  if (top + menuHeight > screen.height - 12) {
    top = Math.max(12, anchor.y - menuHeight - 4);
  }
  const left = Math.min(
    Math.max(12, anchor.x + anchor.width - menuWidth),
    screen.width - menuWidth - 12
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close request actions" />
        <View style={[styles.menu, { top, left, width: menuWidth }]} accessibilityRole="menu">
          <MenuRow
            icon={<ShareIcon />}
            label="Share request"
            enabled={actions.share}
            onPress={onShare}
          />
          <MenuRow
            icon={<FulfilledMenuIcon />}
            label="Mark as fulfilled"
            enabled={actions.fulfill}
            onPress={onMarkFulfilled}
          />
          <MenuRow
            icon={<CancelMenuIcon />}
            label="Cancel request"
            labelColor="#EF4444"
            enabled={actions.cancel}
            onPress={onCancel}
          />
        </View>
      </View>
    </Modal>
  );
}

function MenuRow({
  icon,
  label,
  enabled,
  labelColor = '#1E293B',
  onPress,
}: {
  icon: ReactNode;
  label: string;
  enabled: boolean;
  labelColor?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.menuRow, !enabled && styles.menuRowDisabled]}
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: !enabled }}
    >
      {icon}
      <Text style={[styles.menuLabel, { color: labelColor }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 17,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#EAECF0',
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 1.5,
    elevation: 1,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: '#101828',
  },
  kebab: {
    paddingHorizontal: 2,
    paddingVertical: 4,
    gap: 3,
    alignItems: 'center',
  },
  kebabDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#475467',
  },
  meta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '500',
    color: '#667085',
  },
  track: {
    marginTop: 12,
    marginBottom: 10,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#EAECF0',
    overflow: 'hidden',
  },
  fill: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#2B7FE0',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  amount: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#101828',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 22,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
  },
  menu: {
    position: 'absolute',
    zIndex: 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 20,
    padding: 7,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.25,
    shadowRadius: 17,
    elevation: 8,
  },
  menuRow: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuRowDisabled: {
    opacity: 0.4,
  },
  menuLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
});
