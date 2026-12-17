import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import AddPlusIcon from '@/assets/icons/activity-menu/add-plus.svg';
import { Text } from '@/components/Text';
import { useStoryIndicator } from '@/contexts/StoryIndicatorContext';
import { useUnreadSupportMessageCount } from '@/hooks/useUnreadSupportMessageCount';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const BRAND_BLUE = '#2E8BEA';
const TAB_INACTIVE = '#6B7280';

export function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { hasUnseenStories } = useStoryIndicator();
  const { unreadCount: unreadSupportCount } = useUnreadSupportMessageCount();
  const routes = state.routes.filter((route) => route.name !== 'profile');
  const focusedOptions = descriptors[state.routes[state.index]?.key]?.options;
  const focusedTabBarStyle = StyleSheet.flatten(focusedOptions?.tabBarStyle) as
    | ViewStyle
    | undefined;

  if (focusedTabBarStyle?.display === 'none') {
    return null;
  }

  return (
    <View
      style={[
        styles.container,
        { paddingBottom: Math.max(insets.bottom - 8, 6) },
      ]}
    >
      {routes.map((route) => {
        const { options } = descriptors[route.key];
        const routeIndex = state.routes.findIndex((r) => r.key === route.key);
        const isFocused = state.index === routeIndex;
        const isCreate = route.name === 'create';

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };

        const color = isFocused ? BRAND_BLUE : TAB_INACTIVE;

        if (isCreate) {
          return (
            <View key={route.key} style={styles.tabWrapper}>
              <Pressable
                onPress={onPress}
                style={({ pressed }) => [styles.floatingButton, pressed && styles.floatingButtonPressed]}
                accessibilityRole="button"
                accessibilityLabel={
                  typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name
                }
              >
                <LinearGradient
                  colors={['#2B7FE0', '#16284A']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.floatingGradient}
                >
                  <AddPlusIcon />
                </LinearGradient>
              </Pressable>
            </View>
          );
        }

        const iconName =
          route.name === 'index'
            ? isFocused
              ? 'home'
              : 'home-outline'
            : route.name === 'browse'
              ? 'search-outline'
              : route.name === 'activity'
                ? 'stats-chart-outline'
                : route.name === 'chat'
                  ? isFocused
                    ? 'chatbubbles'
                    : 'chatbubbles-outline'
                  : 'ellipse-outline';

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            style={styles.tab}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            accessibilityLabel={
              typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name
            }
          >
            <View style={styles.iconWrap}>
              <Ionicons name={iconName as keyof typeof Ionicons.glyphMap} size={24} color={color} />
              {route.name === 'activity' && hasUnseenStories ? (
                <View
                  style={styles.unseenDot}
                  accessibilityLabel="New community story"
                />
              ) : null}
              {route.name === 'chat' && unreadSupportCount > 0 ? (
                <View style={styles.messageBadge}>
                  <Text style={styles.messageBadgeText}>
                    {unreadSupportCount > 99 ? '99+' : unreadSupportCount}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, { color }]}>{options.title ?? route.name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 2,
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  iconWrap: {
    width: 28,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unseenDot: {
    position: 'absolute',
    top: 0,
    right: 1,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  messageBadge: {
    position: 'absolute',
    top: -5,
    right: -9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 11,
  },
  tabWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    marginTop: Platform.OS === 'ios' ? -24 : -28,
    shadowColor: '#2B7FE0',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  floatingButtonPressed: {
    opacity: 0.9,
  },
  floatingGradient: {
    flex: 1,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
});
