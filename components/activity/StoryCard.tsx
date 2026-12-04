import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import QuoteIcon from '@/assets/icons/activity/story-mark.svg';
import { Text } from '@/components/Text';
import { formatBegCreatedTimeAgo } from '@/lib/api/beg';
import type { StoryAuthor, StoryHelp } from '@/lib/api/stories';
import { avatarColorFromSeed } from '@/lib/user/avatar-color';

const DONOR_DOTS = ['#2B8AEB', '#F2552C', '#8B5CF6'] as const;

export type StoryCardData = {
  id: string;
  userId: string;
  text: string;
  authorName: string;
  authorInitials: string;
  createdAt: string;
  isOwn: boolean;
  help: StoryHelp | null;
};

export interface StoryCardProps {
  story: StoryCardData;
}

function storyTimeLabel(iso: string) {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return 'Recently';
  const days = (Date.now() - then.getTime()) / 86_400_000;
  if (days < 7) return formatBegCreatedTimeAgo(iso);
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

export function storyAuthorName(user: StoryAuthor) {
  if (user.isAnonymous) return 'Anonymous';
  const first = user.firstName?.trim();
  const last = user.lastName?.trim();
  if (first && last) return `${first} ${last.charAt(0).toUpperCase()}.`;
  if (first) return first;
  return user.displayName?.trim() || user.username?.trim() || 'Member';
}

export function storyAuthorInitials(user: StoryAuthor, name: string) {
  if (user.isAnonymous) return '?';
  const first = user.firstName?.trim();
  const last = user.lastName?.trim();
  if (first && last) return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  const parts = name.replace(/\./g, '').split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
  return (parts[0]?.slice(0, 2) || 'M').toUpperCase();
}

export function StoryCard({ story }: StoryCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [needsMore, setNeedsMore] = useState(false);
  const { text, authorName, authorInitials, createdAt, isOwn, help } = story;
  const avatarColor = avatarColorFromSeed(story.userId || authorName);
  const showFooter = Boolean(help && (help.peopleHelped > 0 || help.amountRaised > 0));

  return (
    <View style={[styles.card, isOwn && styles.ownCard]}>
      <View style={styles.header}>
        <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
          <Text style={styles.avatarText}>{authorInitials}</Text>
        </View>
        <View style={styles.identity}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{authorName}</Text>
            {isOwn ? (
              <View style={styles.ownBadge}>
                <Text style={styles.ownBadgeText}>Your story</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.time}>{storyTimeLabel(createdAt)}</Text>
        </View>
        <View style={styles.quoteButton}>
          <QuoteIcon />
        </View>
      </View>

      <Text
        style={styles.body}
        numberOfLines={expanded ? undefined : 3}
        onTextLayout={(event) => {
          if (expanded) return;
          const shown = event.nativeEvent.lines.map((line) => line.text).join('');
          setNeedsMore(shown.replace(/\s+/g, ' ').trim().length < text.replace(/\s+/g, ' ').trim().length);
        }}
      >
        {text}
      </Text>

      {needsMore && !expanded ? (
        <Pressable onPress={() => setExpanded(true)} hitSlop={6} accessibilityRole="button">
          <Text style={styles.readMore}>Read more</Text>
        </Pressable>
      ) : null}

      {showFooter && help ? (
        <View style={styles.footer}>
          {help.peopleHelped > 0 ? (
            <View style={styles.dots}>
              {DONOR_DOTS.map((color, index) => (
                <View
                  key={color}
                  style={[
                    styles.dot,
                    { backgroundColor: color },
                    index < DONOR_DOTS.length - 1 && styles.dotOverlap,
                  ]}
                />
              ))}
            </View>
          ) : null}
          {help.peopleHelped > 0 ? (
            <Text style={styles.helped}>
              {help.peopleHelped} {help.peopleHelped === 1 ? 'person' : 'people'} helped
            </Text>
          ) : null}
          <Text style={styles.raised}>{formatNaira(help.amountRaised)} raised</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    padding: 17,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  ownCard: {
    borderColor: '#CFE3FB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  identity: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  ownBadge: {
    height: 20,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#2B8AEB',
  },
  time: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  quoteButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 23.25,
    color: '#1E293B',
    paddingTop: 6,
  },
  readMore: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2B8AEB',
    paddingBottom: 6,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E8EE',
    paddingTop: 13,
    marginTop: 6,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  dotOverlap: {
    marginRight: -7,
  },
  helped: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  raised: {
    marginLeft: 'auto',
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
});
