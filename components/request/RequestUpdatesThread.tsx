import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/Text';
import { getBegUpdates, postBegUpdate, type BegUpdateItem } from '@/lib/api/beg';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { getAccessTokenOrTryRefresh } from '@/lib/auth/session-expired';
import { BEG_MAX_UPDATE_WORDS, countDescriptionWords } from '@/lib/beg/description-limits';

type RequestUpdatesThreadProps = {
  begId: string;
  canPost: boolean;
};

function formatUpdateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

export function RequestUpdatesThread({ begId, canPost }: RequestUpdatesThreadProps) {
  const [updates, setUpdates] = useState<BegUpdateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wordCount = countDescriptionWords(draft);
  const overLimit = wordCount > BEG_MAX_UPDATE_WORDS;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessTokenOrTryRefresh();
      const rows = await getBegUpdates(begId, token);
      setUpdates(rows);
      setError(null);
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setLoading(false);
    }
  }, [begId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onPost = async () => {
    const body = draft.trim();
    if (!body || overLimit || posting) return;
    setPosting(true);
    setError(null);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      const created = await postBegUpdate(token, begId, body);
      setUpdates((current) => [...current, created]);
      setDraft('');
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setPosting(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Updates</Text>
      {loading ? <ActivityIndicator color="#2E8BEA" /> : null}
      {!loading && updates.length === 0 ? (
        <Text style={styles.empty}>No updates yet.</Text>
      ) : null}
      {updates.map((update) => (
        <View key={update.id} style={styles.card}>
          <Text style={styles.body}>{update.body}</Text>
          <Text style={styles.time}>{formatUpdateTime(update.createdAt)}</Text>
        </View>
      ))}
      {canPost ? (
        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={`Share an update (max ${BEG_MAX_UPDATE_WORDS} words)`}
            placeholderTextColor="#9CA3AF"
            multiline
            style={styles.input}
          />
          <View style={styles.composerRow}>
            <Text style={[styles.count, overLimit && styles.countOver]}>
              {wordCount}/{BEG_MAX_UPDATE_WORDS} words
            </Text>
            <Pressable
              onPress={() => void onPost()}
              disabled={posting || !draft.trim() || overLimit}
              style={[styles.post, (posting || !draft.trim() || overLimit) && styles.postDisabled]}
              accessibilityRole="button"
            >
              <Text style={styles.postLabel}>{posting ? 'Posting…' : 'Post update'}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    marginBottom: 20,
    gap: 10,
  },
  heading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  empty: {
    color: '#6B7280',
    fontSize: 14,
  },
  card: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: '#1F2937',
  },
  time: {
    fontSize: 12,
    color: '#6B7280',
  },
  composer: {
    gap: 8,
  },
  input: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: '#111827',
    textAlignVertical: 'top',
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  count: {
    color: '#6B7280',
    fontSize: 13,
  },
  countOver: {
    color: '#DC2626',
  },
  post: {
    backgroundColor: '#2E8BEA',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  postDisabled: {
    opacity: 0.5,
  },
  postLabel: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  error: {
    color: '#DC2626',
    fontSize: 13,
  },
});
