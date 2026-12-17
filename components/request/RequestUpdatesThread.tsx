import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import { CTAButton } from '@/components/CTAButton';
import { Text } from '@/components/Text';
import { getBegUpdates, postBegUpdate, type BegUpdateItem } from '@/lib/api/beg';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { getAccessTokenOrTryRefresh } from '@/lib/auth/session-expired';
import { BEG_MAX_UPDATE_WORDS, countDescriptionWords } from '@/lib/beg/description-limits';

const NAVY = '#0F172A';
const MUTED = '#64748B';
const LINE = '#E5E8EE';

type RequestUpdatesThreadProps = {
  begId: string;
  canPost: boolean;
  composerVisible: boolean;
  onCloseComposer: () => void;
  /** Called with the newest published update time, or null when there are none. */
  onLatestChange?: (createdAt: string | null) => void;
};

function formatUpdateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} · ${time}`;
}

export function RequestUpdatesThread({
  begId,
  canPost,
  composerVisible,
  onCloseComposer,
  onLatestChange,
}: RequestUpdatesThreadProps) {
  const insets = useSafeAreaInsets();
  const [updates, setUpdates] = useState<BegUpdateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const wordCount = countDescriptionWords(draft);
  const overLimit = wordCount > BEG_MAX_UPDATE_WORDS;

  const load = useCallback(async () => {
    setLoading(true);
    setUpdates([]);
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

  useEffect(() => {
    const latest = updates.length > 0 ? updates[updates.length - 1]?.createdAt ?? null : null;
    onLatestChange?.(latest);
  }, [onLatestChange, updates]);

  const closeComposer = () => {
    if (posting) return;
    setError(null);
    onCloseComposer();
  };

  const onPost = async () => {
    const body = draft.trim();
    if (!canPost || !body || overLimit || posting) return;
    setPosting(true);
    setError(null);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      const created = await postBegUpdate(token, begId, body);
      setDraft('');
      if (created.held) {
        onCloseComposer();
        Alert.alert('Update needs review', 'This needs a review before it can be published.');
        return;
      }
      setUpdates((current) => [...current, created]);
      setExpanded(true);
      onCloseComposer();
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setPosting(false);
    }
  };

  return (
    <>
      {!loading && error && updates.length === 0 ? (
        <Text style={styles.loadError}>{error}</Text>
      ) : null}
      {updates.length > 0 ? (
        <View style={styles.list}>
          <Pressable
            style={styles.listHeader}
            onPress={() => setExpanded((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={expanded ? 'Hide updates' : 'Show updates'}
          >
            <Text style={styles.listTitle}>Updates</Text>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{updates.length}</Text>
            </View>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={MUTED}
            />
          </Pressable>
          {expanded ? (
            <View style={styles.updateList}>
              {updates.map((update, index) => (
                <View
                  key={update.id}
                  style={[styles.updateRow, index < updates.length - 1 && styles.updateRowDivider]}
                >
                  <Text style={styles.body}>{update.body}</Text>
                  <Text style={styles.time}>{formatUpdateTime(update.createdAt)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <Modal visible={composerVisible} animationType="fade" transparent onRequestClose={closeComposer}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={styles.backdrop} onPress={closeComposer} accessibilityLabel="Close update" />
          <View
            style={[
              styles.dialog,
              { marginTop: insets.top + 12, marginBottom: insets.bottom + 12 },
            ]}
          >
            <Pressable
              style={styles.closeBtn}
              onPress={closeComposer}
              disabled={posting}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <View style={styles.closeCircle}>
                <Ionicons name="close" size={20} color="#6B7280" />
              </View>
            </Pressable>
            <Text style={styles.dialogTitle}>Post an update</Text>
            <Text style={styles.dialogSubtitle}>
              Share how this request is going. It appears under your request.
            </Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Write an update"
              placeholderTextColor="#94A3B8"
              multiline
              editable={!posting}
              style={styles.input}
            />
            <Text style={[styles.count, overLimit && styles.countOver]}>
              {wordCount}/{BEG_MAX_UPDATE_WORDS} words
            </Text>
            {error && composerVisible ? <Text style={styles.error}>{error}</Text> : null}
            {posting ? <ActivityIndicator color="#2B8AEB" /> : null}
            <CTAButton
              label={posting ? 'Posting…' : 'Post update'}
              onPress={() => void onPost()}
              disabled={posting || !draft.trim() || overLimit || !canPost}
              accessibilityLabel="Post update"
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 17,
    paddingVertical: 14,
  },
  listTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: NAVY,
  },
  countPill: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2B8AEB',
  },
  updateList: {
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingHorizontal: 17,
    paddingBottom: 6,
  },
  updateRow: {
    gap: 4,
    paddingVertical: 12,
  },
  updateRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  body: {
    fontSize: 14.5,
    lineHeight: 22,
    color: '#1E293B',
  },
  time: {
    fontSize: 12.5,
    fontWeight: '500',
    color: MUTED,
  },
  loadError: {
    color: '#DC2626',
    fontSize: 13,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  dialog: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    paddingTop: 48,
    paddingHorizontal: 20,
    paddingBottom: 20,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  closeBtn: {
    position: 'absolute',
    right: 12,
    top: 12,
    zIndex: 2,
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: NAVY,
  },
  dialogSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
  },
  input: {
    minHeight: 120,
    borderRadius: 16,
    backgroundColor: '#F1F3F6',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    lineHeight: 21,
    color: NAVY,
    textAlignVertical: 'top',
  },
  count: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
  },
  countOver: {
    color: '#DC2626',
  },
  error: {
    color: '#DC2626',
    fontSize: 13,
  },
});
