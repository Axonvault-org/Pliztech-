import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import MoreIcon from '@/assets/icons/owner-request/more.svg';

import { HeaderNotificationButton } from '@/components/home/HeaderNotificationButton';
import type { RequestCardSafetyProps } from '@/components/request/request-card-safety';
import { RequestCardOverflowMenu } from '@/components/request/RequestCardOverflowMenu';
import { useUnreadNotificationCount } from '@/hooks/useUnreadNotificationCount';

const NOTIFICATIONS_HREF = '/(tabs)/notifications' as Href;

export type RequestDetailHeaderProps = {
  safetyMenu?: RequestCardSafetyProps;
  /** Owner menu. Replaces the notification button so the header matches the requester design. */
  onOwnerMenu?: () => void;
};

function goBackOrHome() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/(tabs)/(main)' as Href);
  }
}

export function RequestDetailHeader({ safetyMenu, onOwnerMenu }: RequestDetailHeaderProps) {
  const { unreadCount } = useUnreadNotificationCount();

  return (
    <View style={styles.header}>
      <Pressable
        onPress={goBackOrHome}
        style={styles.iconButton}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={22} color="#0F172A" />
      </Pressable>
      {onOwnerMenu ? (
        <Pressable
          onPress={onOwnerMenu}
          style={styles.iconButton}
          accessibilityLabel="Request options"
          accessibilityRole="button"
        >
          <MoreIcon />
        </Pressable>
      ) : (
      <View style={styles.rightCluster}>
        <HeaderNotificationButton
          variant="detail"
          onPress={() => router.push(NOTIFICATIONS_HREF)}
          unreadCount={unreadCount}
        />
        {safetyMenu ? (
          <RequestCardOverflowMenu
            variant="header"
            target={safetyMenu.target}
            isHidden={safetyMenu.isHidden}
            isBlocked={safetyMenu.isBlocked}
            showFlag={safetyMenu.showFlag}
            onToggleHidden={safetyMenu.onToggleHidden}
            onToggleBlocked={safetyMenu.onToggleBlocked}
            onFlag={safetyMenu.onFlag}
          />
        ) : null}
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#F1F3F6',
    borderWidth: 1,
    borderColor: '#E5E8EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    zIndex: 10,
  },
});
