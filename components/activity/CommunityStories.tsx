import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { router, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import {
  StoryCard,
  storyAuthorInitials,
  storyAuthorName,
  type StoryCardData,
} from '@/components/activity/StoryCard';
import { StoryCardSkeleton } from '@/components/activity/StoryCardSkeleton';
import { getStoriesFeed, type StoryItem } from '@/lib/api/stories';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { useCurrentUser } from '@/contexts/CurrentUserContext';
import { getAccessToken } from '@/lib/auth/access-token';
import {
  isUnauthorizedSessionError,
  recoverFromUnauthorized,
} from '@/lib/auth/session-expired';

function storyItemToCardData(item: StoryItem, currentUserId: string | null): StoryCardData {
  const authorName = storyAuthorName(item.user);
  return {
    id: item.id,
    userId: item.userId ?? item.id,
    text: item.content,
    authorName,
    authorInitials: storyAuthorInitials(item.user, authorName),
    createdAt: item.createdAt,
    isOwn: Boolean(currentUserId && item.userId && item.userId === currentUserId),
    help: item.help ?? null,
  };
}

export function CommunityStories() {
  const { signOut, user } = useCurrentUser();
  const [stories, setStories] = useState<StoryCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (retryAfterRefresh = false) => {
      setError(null);
      try {
        const token = await getAccessToken();
        if (!token) {
          setStories([]);
          setLoading(false);
          return;
        }
        const res = await getStoriesFeed(token, { page: 1, limit: 20 });
        setStories(res.stories.map((item) => storyItemToCardData(item, user?.id ?? null)));
      } catch (e) {
        if (isUnauthorizedSessionError(e) && !retryAfterRefresh) {
          const recovered = await recoverFromUnauthorized(signOut);
          if (recovered) {
            await load(true);
            return;
          }
        }
        setStories([]);
        setError(e instanceof Error ? formatPlizApiErrorForUser(e) : 'Could not load stories.');
      } finally {
        setLoading(false);
      }
    },
    [signOut, user?.id]
  );

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load])
  );

  return (
    <View style={styles.container}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.sectionIcon}>
            <Ionicons name="sparkles" size={20} color="#2E8BEA" />
          </View>
          <Text style={styles.sectionTitle}>Community Stories</Text>
        </View>
        <Pressable
          onPress={() => router.push('/(tabs)/share-story' as Href)}
          style={styles.shareStoryBtn}
          accessibilityRole="button"
          accessibilityLabel="Add your testimony"
        >
          <Ionicons name="create-outline" size={17} color="#2E8BEA" />
          <Text style={styles.shareStoryText}>Add testimony</Text>
        </Pressable>
      </View>

      {loading ? (
        <StoryCardSkeleton />
      ) : error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : stories.length === 0 ? (
        <Text style={styles.emptyText}>
          No approved stories yet. Share yours from a funded request or the stories screen.
        </Text>
      ) : (
        <View style={styles.list}>
          {stories.map((story) => (
            <StoryCard key={story.id} story={story} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  sectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1F2937',
  },
  shareStoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
  },
  shareStoryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2E8BEA',
  },
  errorText: {
    fontSize: 14,
    color: '#B45309',
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: '#6B7280',
    lineHeight: 20,
    marginBottom: 8,
  },
  list: {
    gap: 14,
  },
});
