import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { toggleReaction } from '@/lib/api/reactions';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { withUnauthorizedRecovery } from '@/lib/auth/session-expired';
import { requestReactionChoices } from '@/lib/beg/request-reactions';
import { useBegReactionsQuery } from '@/hooks/queries/useBegDetailQueries';
import { queryKeys } from '@/lib/query/query-keys';

const BLUE = '#2B8AEB';
const NAVY = '#0F172A';
const COUNT = '#1E293B';

type RequestCardReactionButtonProps = {
  begId: string;
  reactionCount?: number;
  signOut: () => Promise<void>;
  pickerOpen: boolean;
  onPickerOpenChange: (open: boolean) => void;
};

export function RequestCardReactionButton({
  begId,
  reactionCount = 0,
  signOut,
  pickerOpen,
  onPickerOpenChange,
}: RequestCardReactionButtonProps) {
  const queryClient = useQueryClient();
  const reactionsQuery = useBegReactionsQuery(begId, signOut);
  const reactions = reactionsQuery.data ?? null;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const userReaction = reactions?.userReaction ?? null;
  const shownCount = reactions?.totalReactions ?? reactionCount;
  const choices = requestReactionChoices(userReaction);

  const onChoose = useCallback(
    async (emoji: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const data = await withUnauthorizedRecovery(signOut, (token) =>
          toggleReaction(token, 'beg', begId, emoji)
        );
        queryClient.setQueryData(queryKeys.begReactions(begId), data);
        onPickerOpenChange(false);
      } catch (error) {
        Alert.alert('Could not react', formatPlizApiErrorForUser(error));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [begId, onPickerOpenChange, queryClient, signOut]
  );

  return (
    <View style={styles.host}>
      {pickerOpen ? (
        <View style={styles.picker}>
          {choices.map(({ emoji, label }) => {
            const selected = userReaction === emoji;
            return (
              <Pressable
                key={emoji}
                style={[styles.choice, selected && styles.choiceSelected]}
                disabled={busy}
                onPress={(event) => {
                  event.stopPropagation();
                  void onChoose(emoji);
                }}
                accessibilityRole="button"
                accessibilityLabel={selected ? `Remove ${label} reaction` : `React with ${label}`}
                accessibilityState={{ selected, disabled: busy }}
              >
                <Text style={styles.choiceEmoji}>{emoji}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Pressable
        style={[styles.trigger, userReaction ? styles.triggerSelected : null, busy && styles.busy]}
        disabled={busy}
        onPress={(event) => {
          event.stopPropagation();
          onPickerOpenChange(!pickerOpen);
        }}
        accessibilityRole="button"
        accessibilityLabel={
          userReaction
            ? `Your reaction ${userReaction}, ${shownCount}. Change reaction`
            : `React to this request, ${shownCount} reactions`
        }
        accessibilityState={{ expanded: pickerOpen }}
      >
        {userReaction ? (
          <Text style={styles.selectedEmoji}>{userReaction}</Text>
        ) : (
          <Ionicons name="heart-outline" size={20} color={NAVY} />
        )}
        <Text style={[styles.count, userReaction ? styles.countSelected : null]}>{shownCount}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'relative',
    justifyContent: 'center',
  },
  picker: {
    position: 'absolute',
    left: 0,
    bottom: 44,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 13,
    elevation: 8,
    zIndex: 4,
  },
  choice: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  choiceSelected: {
    backgroundColor: '#EAF3FE',
  },
  choiceEmoji: {
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
  },
  trigger: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  triggerSelected: {
    backgroundColor: '#EAF3FE',
    borderColor: BLUE,
  },
  busy: {
    opacity: 0.6,
  },
  selectedEmoji: {
    fontSize: 19,
    lineHeight: 22,
  },
  count: {
    fontSize: 12,
    fontWeight: '600',
    color: COUNT,
  },
  countSelected: {
    fontWeight: '700',
    color: BLUE,
  },
});
