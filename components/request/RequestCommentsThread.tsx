import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReportContentSheet } from '@/components/safety/ReportContentSheet';
import { Text } from '@/components/Text';
import {
  createBegComment,
  deleteBegComment,
  listBegComments,
  reportBegComment,
  updateBegComment,
  type BegComment,
} from '@/lib/api/comments';
import type { ReportContentBody } from '@/lib/api/reports';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { ProfileAvatarRing } from '@/components/profile/ProfileAvatarRing';
import { RequesterAvatar } from '@/components/request/RequesterAvatar';
import {
  avatarColorFromSeed,
  displayFullName,
  initialsFromDisplayName,
  useCurrentUser,
} from '@/contexts/CurrentUserContext';
import { formatBegCreatedTimeAgo } from '@/lib/api/beg';
import { REQUEST_REACTION_EMOJIS } from '@/lib/beg/request-reactions';
import { getAccessTokenOrTryRefresh } from '@/lib/auth/session-expired';
import { useProfilePictureQuery } from '@/hooks/queries/useHomeQueries';
import { setCachedBegCommentCount } from '@/lib/query/beg-feed-cache';
import NewestIcon from '@/assets/icons/donor-request/newest.svg';
import CommentEmptyIcon from '@/assets/icons/owner-request/comment-empty.svg';
import CommentHeartIcon from '@/assets/icons/owner-request/comment-heart.svg';
import SendIcon from '@/assets/icons/owner-request/send.svg';

const COMMENT_MAX_LENGTH = 500;

type RequestCommentsThreadProps = {
  begId: string;
  canCompose: boolean;
  promptSignIn?: boolean;
  currentUserId?: string | null;
  onCountChange?: (count: number) => void;
  /** Owner request page uses the card layout from the requester design. */
  appearance?: 'default' | 'owner' | 'sheet' | 'donor';
  composerInitial?: string;
  composerColor?: string;
};

const COMMENT_SUGGESTIONS = ['🙏 Praying for you', '❤️ Sending love', '🎉 You’ve got this'] as const;

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return (parts[0] ?? '?').slice(0, 2).toUpperCase();
}

function formatCommentTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function threadItems(comments: BegComment[]): { comment: BegComment; indent: boolean }[] {
  const rootIds = new Set(comments.filter((comment) => !comment.parentId).map((comment) => comment.id));
  const replies = new Map<string, BegComment[]>();
  const roots: BegComment[] = [];
  for (const comment of comments) {
    if (comment.parentId && rootIds.has(comment.parentId)) {
      const list = replies.get(comment.parentId) ?? [];
      list.push(comment);
      replies.set(comment.parentId, list);
    } else if (!comment.parentId) {
      roots.push(comment);
    }
  }
  const items: { comment: BegComment; indent: boolean }[] = [];
  for (const root of roots) {
    items.push({ comment: root, indent: false });
    const children = replies.get(root.id) ?? [];
    children.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const child of children) items.push({ comment: child, indent: true });
  }
  return items;
}

function wasEdited(comment: BegComment): boolean {
  const created = new Date(comment.createdAt).getTime();
  const updated = new Date(comment.updatedAt).getTime();
  return Number.isFinite(created) && Number.isFinite(updated) && updated - created > 2000;
}

function CommentSignInPrompt({ begId, style }: { begId: string; style?: object }) {
  if (Platform.OS === 'web') {
    return (
      <Text style={[styles.signInPlain, style]}>
        <Text
          style={styles.signInLink}
          onPress={() =>
            router.push(
              `/(auth)/login?next=${encodeURIComponent(`/request/${begId}?plz_share=1`)}` as import('expo-router').Href
            )
          }
          accessibilityRole="link"
        >
          Log in
        </Text>
        {' or '}
        <Text
          style={styles.signInLink}
          onPress={() =>
            router.push(
              `/(auth)/register?next=${encodeURIComponent(`/request/${begId}?plz_share=1`)}` as import('expo-router').Href
            )
          }
          accessibilityRole="link"
        >
          sign up
        </Text>
        {' to comment on this request, or '}
        <Text
          style={styles.signInLink}
          onPress={() => {
            void Linking.openURL(begId ? `plz://request/${begId}?plz_share=1` : 'plz://');
          }}
          accessibilityRole="link"
        >
          open the app
        </Text>
        .
      </Text>
    );
  }

  return (
    <Pressable
      onPress={() =>
        router.push(
          `/(auth)/login?next=${encodeURIComponent(`/request/${begId}`)}` as import('expo-router').Href
        )
      }
      accessibilityRole="button"
      style={style}
    >
      <Text style={styles.signIn}>Sign in to comment on this request.</Text>
    </Pressable>
  );
}

export function RequestCommentsThread({
  begId,
  canCompose,
  promptSignIn = false,
  currentUserId,
  onCountChange,
  appearance = 'default',
  composerInitial = '?',
  composerColor = '#2B8AEB',
}: RequestCommentsThreadProps) {
  const [comments, setComments] = useState<BegComment[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reportComment, setReportComment] = useState<BegComment | null>(null);
  const queryClient = useQueryClient();
  const { user: me, signOut } = useCurrentUser();
  const profilePicture = useProfilePictureQuery(signOut).data;
  const meAnonymous = Boolean(me?.profile?.isAnonymous);
  const meName = displayFullName(me);
  const meInitial = me ? initialsFromDisplayName(meName) : composerInitial;
  const meAvatarUrl = meAnonymous
    ? null
    : profilePicture?.displayUrl || me?.avatar?.displayUrl || me?.avatar?.avatarUrl || null;
  const meAvatarColor = profilePicture?.avatarColor || me?.avatar?.avatarColor || composerColor;

  const applyList = useCallback(
    (next: BegComment[], nextCount = next.length) => {
      setComments(next);
      setCount(nextCount);
      onCountChange?.(nextCount);
      setCachedBegCommentCount(queryClient, begId, nextCount);
    },
    [begId, onCountChange, queryClient]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessTokenOrTryRefresh();
      const result = await listBegComments(begId, token);
      applyList(result.comments, result.commentCount);
      setError(null);
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setLoading(false);
    }
  }, [applyList, begId]);

  useEffect(() => {
    void load();
  }, [load]);

  const postBody = async (raw: string) => {
    const body = raw.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      const created = await createBegComment(token, begId, body, replyTo?.id ?? null);
      applyList([created, ...comments.filter((comment) => comment.id !== created.id)], count + 1);
      setDraft('');
      setReplyTo(null);
      setNotice('Comment posted.');
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setBusy(false);
    }
  };

  const onPost = () => postBody(draft);

  const onSaveEdit = async () => {
    const body = editingBody.trim();
    if (!editingId || !body || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      const updated = await updateBegComment(token, begId, editingId, body);
      applyList(comments.map((comment) => (comment.id === updated.id ? updated : comment)));
      setEditingId(null);
      setEditingBody('');
      setNotice('Comment updated.');
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setBusy(false);
    }
  };

  const onDelete = (comment: BegComment) => {
    Alert.alert('Delete this comment?', 'It will be removed from this request.', [
      { text: 'Keep comment', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void confirmDelete(comment),
      },
    ]);
  };

  const confirmDelete = async (comment: BegComment) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      await deleteBegComment(token, begId, comment.id);
      const removed = comments.filter(
        (row) => row.id === comment.id || row.parentId === comment.id
      ).length;
      applyList(
        comments.filter((row) => row.id !== comment.id && row.parentId !== comment.id),
        Math.max(0, count - removed)
      );
      setNotice('Comment deleted.');
    } catch (e) {
      setError(formatPlizApiErrorForUser(e));
    } finally {
      setBusy(false);
    }
  };

  const ownerLayout = appearance === 'owner';
  const sheetLayout = appearance === 'sheet';
  const insets = useSafeAreaInsets();
  const composerRef = useRef<TextInput>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const items = useMemo(() => threadItems(comments), [comments]);

  useEffect(() => {
    setReplyTo(null);
  }, [begId]);

  const beginReply = (comment: BegComment) => {
    if (comment.parentId) return;
    setReplyTo({ id: comment.id, name: comment.author.name });
    composerRef.current?.focus();
  };

  const commentMenu = (comment: BegComment) => {
    const mine = Boolean(currentUserId && comment.author.id === currentUserId);
    if (mine) {
      Alert.alert(comment.author.name, undefined, [
        {
          text: 'Edit',
          onPress: () => {
            setEditingId(comment.id);
            setEditingBody(comment.body);
          },
        },
        { text: 'Delete', style: 'destructive', onPress: () => onDelete(comment) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    if (currentUserId) {
      Alert.alert(comment.author.name, undefined, [
        { text: 'Report', onPress: () => setReportComment(comment) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  if (sheetLayout) {
    return (
      <View style={styles.sheetWrap}>
        <ScrollView
          style={styles.sheetList}
          contentContainerStyle={comments.length === 0 ? styles.sheetListEmpty : styles.sheetListContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {loading ? <ActivityIndicator color="#2B8AEB" style={styles.sheetSpinner} /> : null}
          {!loading && comments.length === 0 ? (
            <CommentEmptyState
              canCompose={canCompose}
              busy={busy}
              showEmojiRow={false}
              onSuggest={(text) => void postBody(text)}
              onEmoji={(emoji) =>
                setDraft((current) => `${current}${emoji}`.slice(0, COMMENT_MAX_LENGTH))
              }
            />
          ) : null}
          {items.map(({ comment, indent }) => {
            const editing = editingId === comment.id;
            return (
              <Pressable
                key={comment.id}
                style={[styles.sheetComment, indent && styles.replyIndent]}
                onLongPress={() => commentMenu(comment)}
                delayLongPress={280}
              >
                <RequesterAvatar
                  size={indent ? 28 : 34}
                  initial={initialsFromName(comment.author.name)}
                  avatarColor={comment.author.avatarColor || avatarColorFromSeed(comment.author.id)}
                  avatarUrl={
                    me?.id === comment.author.id && meAvatarUrl
                      ? meAvatarUrl
                      : comment.author.avatarUrl
                  }
                  maskAvatar={comment.author.name.trim().toLowerCase() === 'anonymous'}
                  previewPhoto={false}
                />
                <View style={styles.sheetCommentCopy}>
                  <View style={styles.sheetNameRow}>
                    <Text style={styles.sheetName} numberOfLines={1}>
                      {comment.author.name}
                    </Text>
                    <Text style={styles.sheetTime}>
                      {formatBegCreatedTimeAgo(comment.createdAt)}
                      {wasEdited(comment) ? ' · Edited' : ''}
                    </Text>
                  </View>
                  {editing ? (
                    <TextInput
                      value={editingBody}
                      onChangeText={setEditingBody}
                      multiline
                      maxLength={COMMENT_MAX_LENGTH}
                      style={styles.sheetEditInput}
                    />
                  ) : (
                    <Text style={styles.sheetBody}>{comment.body}</Text>
                  )}
                  {editing ? (
                    <View style={styles.sheetEditActions}>
                      <Pressable onPress={() => void onSaveEdit()} disabled={busy || !editingBody.trim()}>
                        <Text style={styles.action}>Save</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setEditingId(null);
                          setEditingBody('');
                        }}
                      >
                        <Text style={styles.actionMuted}>Cancel</Text>
                      </Pressable>
                    </View>
                  ) : canCompose && !indent ? (
                    <Pressable onPress={() => beginReply(comment)} hitSlop={6}>
                      <Text style={styles.sheetReply}>Reply</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.sheetHeart}>
                  <CommentHeartIcon />
                </View>
              </Pressable>
            );
          })}
          {error ? <Text style={styles.sheetError}>{error}</Text> : null}
        </ScrollView>
        <View style={[styles.sheetDock, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {replyTo && canCompose ? (
            <View style={styles.replyingBar}>
              <Text style={styles.replyingText}>Replying to {replyTo.name}</Text>
              <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                <Text style={styles.replyingCancel}>Cancel</Text>
              </Pressable>
            </View>
          ) : null}
          {canCompose ? (
            <View style={styles.sheetEmojiRow}>
              {REQUEST_REACTION_EMOJIS.map(({ emoji, label }) => (
                <Pressable
                  key={emoji}
                  style={styles.emojiButton}
                  onPress={() =>
                    setDraft((current) => `${current}${emoji}`.slice(0, COMMENT_MAX_LENGTH))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Insert ${label}`}
                >
                  <Text style={styles.emoji}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {canCompose ? (
            <View style={styles.sheetComposer}>
              <ProfileAvatarRing imageSize={28}>
                <RequesterAvatar
                  size={28}
                  initial={meInitial}
                  avatarColor={meAvatarColor}
                  avatarUrl={meAvatarUrl}
                  maskAvatar={meAnonymous}
                  previewPhoto={false}
                />
              </ProfileAvatarRing>
              <TextInput
                ref={composerRef}
                value={draft}
                onChangeText={setDraft}
                placeholder={replyTo ? `Reply to ${replyTo.name}…` : 'Add a comment…'}
                placeholderTextColor="#64748B"
                maxLength={COMMENT_MAX_LENGTH}
                style={styles.sheetInput}
              />
              <Pressable
                onPress={() => void onPost()}
                disabled={busy || !draft.trim()}
                style={[styles.sheetSend, (busy || !draft.trim()) && styles.postDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Post comment"
              >
                <SendIcon />
              </Pressable>
            </View>
          ) : promptSignIn ? (
            <Pressable
              onPress={() =>
                router.push(
                  `/(auth)/login?next=${encodeURIComponent(`/request/${begId}`)}` as import('expo-router').Href
                )
              }
              accessibilityRole="button"
              style={styles.sheetSignIn}
            >
              <Text style={styles.signIn}>Sign in to comment on this request.</Text>
            </Pressable>
          ) : (
            <Text style={styles.sheetLocked}>Comments open once this request is approved.</Text>
          )}
        </View>
        <ReportContentSheet
          visible={reportComment != null}
          target={
            reportComment
              ? { type: 'comment', id: reportComment.id, label: reportComment.body }
              : null
          }
          onClose={() => setReportComment(null)}
          onSubmit={async (body: ReportContentBody) => {
            if (!reportComment) return;
            const token = await getAccessTokenOrTryRefresh();
            if (!token) {
              throw new Error('Please sign in and try again.');
            }
            await reportBegComment(token, begId, reportComment.id, body);
          }}
        />
      </View>
    );
  }

  if (appearance === 'donor') {
    return (
      <View style={styles.donorWrap}>
        <View style={styles.donorHeader}>
          <Text style={styles.donorTitle}>Comments</Text>
          <View style={styles.donorCount}>
            <Text style={styles.donorCountText}>{count}</Text>
          </View>
          <View style={styles.donorNewest}>
            <Text style={styles.donorNewestText}>Newest</Text>
            <NewestIcon />
          </View>
        </View>
        <View style={styles.donorCard}>
          {loading ? <ActivityIndicator color="#2B8AEB" style={styles.sheetSpinner} /> : null}
          {!loading && comments.length === 0 ? (
            <CommentEmptyState
              canCompose={canCompose}
              busy={busy}
              showEmojiRow={false}
              onSuggest={(text) => void postBody(text)}
              onEmoji={(emoji) =>
                setDraft((current) => `${current}${emoji}`.slice(0, COMMENT_MAX_LENGTH))
              }
            />
          ) : null}
          {items.map(({ comment, indent }) => {
            const editing = editingId === comment.id;
            return (
              <Pressable
                key={comment.id}
                style={[styles.sheetComment, styles.donorCommentRow, indent && styles.replyIndent]}
                onLongPress={() => commentMenu(comment)}
                delayLongPress={280}
              >
                <RequesterAvatar
                  size={indent ? 28 : 36}
                  initial={initialsFromName(comment.author.name)}
                  avatarColor={comment.author.avatarColor || avatarColorFromSeed(comment.author.id)}
                  avatarUrl={
                    me?.id === comment.author.id && meAvatarUrl
                      ? meAvatarUrl
                      : comment.author.avatarUrl
                  }
                  maskAvatar={comment.author.name.trim().toLowerCase() === 'anonymous'}
                  previewPhoto={false}
                />
                <View style={styles.sheetCommentCopy}>
                  <View style={styles.sheetNameRow}>
                    <Text style={styles.donorName} numberOfLines={1}>
                      {comment.author.name}
                    </Text>
                    <Text style={styles.sheetTime}>
                      {formatBegCreatedTimeAgo(comment.createdAt)}
                      {wasEdited(comment) ? ' · Edited' : ''}
                    </Text>
                  </View>
                  {editing ? (
                    <TextInput
                      value={editingBody}
                      onChangeText={setEditingBody}
                      multiline
                      maxLength={COMMENT_MAX_LENGTH}
                      style={styles.sheetEditInput}
                    />
                  ) : (
                    <Text style={styles.donorBody}>{comment.body}</Text>
                  )}
                  {editing ? (
                    <View style={styles.sheetEditActions}>
                      <Pressable onPress={() => void onSaveEdit()} disabled={busy || !editingBody.trim()}>
                        <Text style={styles.action}>Save</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setEditingId(null);
                          setEditingBody('');
                        }}
                      >
                        <Text style={styles.actionMuted}>Cancel</Text>
                      </Pressable>
                    </View>
                  ) : canCompose && !indent ? (
                    <Pressable onPress={() => beginReply(comment)} hitSlop={6}>
                      <Text style={styles.donorReply}>Reply</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.sheetHeart}>
                  <CommentHeartIcon />
                </View>
              </Pressable>
            );
          })}
          {error ? <Text style={styles.sheetError}>{error}</Text> : null}
          {canCompose ? (
            <>
              {replyTo ? (
                <View style={styles.replyingBar}>
                  <Text style={styles.replyingText}>Replying to {replyTo.name}</Text>
                  <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                    <Text style={styles.replyingCancel}>Cancel</Text>
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.sheetEmojiRow}>
                {REQUEST_REACTION_EMOJIS.map(({ emoji, label }) => (
                  <Pressable
                    key={emoji}
                    style={styles.emojiButton}
                    onPress={() =>
                      setDraft((current) => `${current}${emoji}`.slice(0, COMMENT_MAX_LENGTH))
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Insert ${label}`}
                  >
                    <Text style={styles.emoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.donorComposer}>
                <ProfileAvatarRing imageSize={28}>
                  <RequesterAvatar
                    size={28}
                    initial={meInitial}
                    avatarColor={meAvatarColor}
                    avatarUrl={meAvatarUrl}
                    maskAvatar={meAnonymous}
                    previewPhoto={false}
                  />
                </ProfileAvatarRing>
                <TextInput
                  ref={composerRef}
                  value={draft}
                  onChangeText={setDraft}
                placeholder={replyTo ? `Reply to ${replyTo.name}…` : 'Add a comment…'}
                placeholderTextColor="#64748B"
                maxLength={COMMENT_MAX_LENGTH}
                style={styles.donorInput}
                />
                <Pressable
                  onPress={() => void onPost()}
                  disabled={busy || !draft.trim()}
                  style={[styles.sheetSend, (busy || !draft.trim()) && styles.postDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel="Post comment"
                >
                  <SendIcon />
                </Pressable>
              </View>
            </>
          ) : promptSignIn ? (
            <CommentSignInPrompt begId={begId} style={styles.sheetSignIn} />
          ) : null}
        </View>
        <ReportContentSheet
          visible={reportComment != null}
          target={
            reportComment
              ? { type: 'comment', id: reportComment.id, label: reportComment.body }
              : null
          }
          onClose={() => setReportComment(null)}
          onSubmit={async (body: ReportContentBody) => {
            if (!reportComment) return;
            const token = await getAccessTokenOrTryRefresh();
            if (!token) {
              throw new Error('Please sign in and try again.');
            }
            await reportBegComment(token, begId, reportComment.id, body);
          }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, ownerLayout && styles.ownerWrap]}>
      {ownerLayout ? null : (
        <Text style={styles.heading}>Comments{loading ? '' : ` (${count})`}</Text>
      )}
      <View style={ownerLayout ? styles.ownerCard : undefined}>
      {!loading && comments.length === 0 ? (
        <CommentEmptyState
          canCompose={canCompose}
          busy={busy}
          onSuggest={(text) => void postBody(text)}
          onEmoji={(emoji) =>
            setDraft((current) => `${current}${emoji}`.slice(0, COMMENT_MAX_LENGTH))
          }
        />
      ) : null}
      {items.map(({ comment, indent }) => {
        const mine = Boolean(currentUserId && comment.author.id === currentUserId);
        const editing = editingId === comment.id;
        const row = (
          <>
            <View style={ownerLayout ? styles.ownerMeta : styles.metaRow}>
              <Text style={styles.name}>{comment.author.name}</Text>
              <Text style={styles.time}>
                {formatCommentTime(comment.createdAt)}
                {wasEdited(comment) ? ' · Edited' : ''}
              </Text>
            </View>
            {editing ? (
              <TextInput
                value={editingBody}
                onChangeText={setEditingBody}
                multiline
                maxLength={COMMENT_MAX_LENGTH}
                style={styles.input}
              />
            ) : (
              <Text style={ownerLayout ? styles.ownerBody : styles.body}>{comment.body}</Text>
            )}
            <View style={styles.actions}>
              {mine && editing ? (
                <>
                  <Pressable onPress={() => void onSaveEdit()} disabled={busy || !editingBody.trim()}>
                    <Text style={styles.action}>Save</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setEditingId(null);
                      setEditingBody('');
                    }}
                  >
                    <Text style={styles.actionMuted}>Cancel</Text>
                  </Pressable>
                </>
              ) : null}
              {mine && !editing ? (
                <>
                  <Pressable
                    onPress={() => {
                      setEditingId(comment.id);
                      setEditingBody(comment.body);
                    }}
                  >
                    <Text style={styles.action}>Edit</Text>
                  </Pressable>
                  <Pressable onPress={() => onDelete(comment)} disabled={busy}>
                    <Text style={styles.actionDanger}>Delete</Text>
                  </Pressable>
                </>
              ) : null}
              {!indent && canCompose && !editing ? (
                <Pressable onPress={() => beginReply(comment)}>
                  <Text style={styles.actionMuted}>Reply</Text>
                </Pressable>
              ) : null}
              {!mine && currentUserId ? (
                <Pressable onPress={() => setReportComment(comment)}>
                  <Text style={styles.actionMuted}>Report</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        );
        if (!ownerLayout) {
          return (
            <View key={comment.id} style={[styles.card, indent && styles.replyCard]}>
              {row}
            </View>
          );
        }
        return (
          <View key={comment.id} style={[styles.ownerComment, indent && styles.replyIndent]}>
            <RequesterAvatar
              size={34}
              initial={initialsFromName(comment.author.name)}
              avatarColor={comment.author.avatarColor || avatarColorFromSeed(comment.author.id)}
              avatarUrl={
                me?.id === comment.author.id && meAvatarUrl
                  ? meAvatarUrl
                  : comment.author.avatarUrl
              }
              maskAvatar={comment.author.name.trim().toLowerCase() === 'anonymous'}
              previewPhoto={false}
            />
            <View style={styles.ownerCommentCopy}>{row}</View>
          </View>
        );
      })}
      {canCompose && ownerLayout ? (
        <View>
          {replyTo ? (
            <View style={styles.replyingBar}>
              <Text style={styles.replyingText}>Replying to {replyTo.name}</Text>
              <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                <Text style={styles.replyingCancel}>Cancel</Text>
              </Pressable>
            </View>
          ) : null}
        <View style={styles.ownerComposer}>
          <ProfileAvatarRing imageSize={comments.length === 0 ? 28 : 34}>
            <RequesterAvatar
              size={comments.length === 0 ? 28 : 34}
              initial={meInitial}
              avatarColor={meAvatarColor}
              avatarUrl={meAvatarUrl}
              maskAvatar={meAnonymous}
              previewPhoto={false}
            />
          </ProfileAvatarRing>
          <TextInput
            ref={composerRef}
            value={draft}
            onChangeText={setDraft}
            placeholder={
              replyTo
                ? `Reply to ${replyTo.name}…`
                : comments.length === 0
                  ? 'Add a comment…'
                  : 'Reply as the requester…'
            }
            placeholderTextColor="#64748B"
            maxLength={COMMENT_MAX_LENGTH}
            style={styles.ownerInput}
          />
          <Pressable
            onPress={() => void onPost()}
            disabled={busy || !draft.trim()}
            style={[styles.ownerSend, (busy || !draft.trim()) && styles.postDisabled]}
            accessibilityRole="button"
            accessibilityLabel="Post comment"
          >
            <SendIcon />
          </Pressable>
        </View>
        </View>
      ) : null}
      </View>
      {canCompose && !ownerLayout ? (
        <View style={styles.composer}>
          {replyTo ? (
            <View style={styles.replyingBar}>
              <Text style={styles.replyingText}>Replying to {replyTo.name}</Text>
              <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                <Text style={styles.replyingCancel}>Cancel</Text>
              </Pressable>
            </View>
          ) : null}
          <TextInput
            ref={composerRef}
            value={draft}
            onChangeText={setDraft}
            placeholder={replyTo ? `Reply to ${replyTo.name}…` : 'Encourage this request'}
            placeholderTextColor="#9CA3AF"
            multiline
            maxLength={COMMENT_MAX_LENGTH}
            style={styles.input}
          />
          <View style={styles.composerRow}>
            <Text style={styles.count}>
              {draft.trim().length}/{COMMENT_MAX_LENGTH}
            </Text>
            <Pressable
              onPress={() => void onPost()}
              disabled={busy || !draft.trim()}
              style={[styles.post, (busy || !draft.trim()) && styles.postDisabled]}
              accessibilityRole="button"
              accessibilityLabel="Post comment"
            >
              <Text style={styles.postLabel}>{busy ? 'Posting…' : 'Post comment'}</Text>
            </Pressable>
          </View>
        </View>
      ) : promptSignIn ? (
        <CommentSignInPrompt begId={begId} />
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color="#2E8BEA" /> : null}
      <ReportContentSheet
        visible={reportComment != null}
        target={
          reportComment
            ? { type: 'comment', id: reportComment.id, label: reportComment.body }
            : null
        }
        onClose={() => setReportComment(null)}
        onSubmit={async (body: ReportContentBody) => {
          if (!reportComment) return;
          const token = await getAccessTokenOrTryRefresh();
          if (!token) {
            throw new Error('Please sign in and try again.');
          }
          await reportBegComment(token, begId, reportComment.id, body);
        }}
      />
    </View>
  );
}

function CommentEmptyState({
  canCompose,
  busy,
  showEmojiRow = true,
  onSuggest,
  onEmoji,
}: {
  canCompose: boolean;
  busy: boolean;
  showEmojiRow?: boolean;
  onSuggest: (text: string) => void;
  onEmoji: (emoji: string) => void;
}) {
  return (
    <View>
      <View style={styles.emptyState}>
        <View style={styles.emptyIcon}>
          <CommentEmptyIcon />
        </View>
        <Text style={styles.emptyTitle}>No comments yet</Text>
        <Text style={styles.emptyBody}>Be the first to show some support with a kind word.</Text>
        {canCompose ? (
          <View style={styles.suggestionWrap}>
            {COMMENT_SUGGESTIONS.map((suggestion) => (
              <Pressable
                key={suggestion}
                style={styles.suggestion}
                disabled={busy}
                onPress={() => onSuggest(suggestion)}
                accessibilityRole="button"
                accessibilityLabel={`Comment ${suggestion}`}
              >
                <Text style={styles.suggestionText}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      {canCompose && showEmojiRow ? (
        <View style={styles.emojiRow}>
          {REQUEST_REACTION_EMOJIS.map(({ emoji, label }) => (
            <Pressable
              key={emoji}
              style={styles.emojiButton}
              onPress={() => onEmoji(emoji)}
              accessibilityRole="button"
              accessibilityLabel={`Insert ${label}`}
            >
              <Text style={styles.emoji}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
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
  emptyState: {
    alignItems: 'center',
    paddingTop: 30,
    paddingBottom: 16,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptyBody: {
    marginTop: 4,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
  },
  suggestionWrap: {
    marginTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  suggestion: {
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CFE3FB',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionText: {
    color: '#2B8AEB',
    fontSize: 12.5,
    fontWeight: '600',
  },
  emojiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  emojiButton: {
    width: 36,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: {
    fontSize: 22,
  },
  card: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  metaRow: {
    gap: 2,
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  time: {
    fontSize: 12,
    color: '#6B7280',
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: '#1F2937',
  },
  actions: {
    flexDirection: 'row',
    gap: 14,
  },
  action: {
    color: '#2E8BEA',
    fontSize: 13,
    fontWeight: '600',
  },
  actionMuted: {
    color: '#6B7280',
    fontSize: 13,
    fontWeight: '600',
  },
  actionDanger: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '600',
  },
  composer: {
    gap: 8,
  },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: '#111827',
    textAlignVertical: 'top',
    backgroundColor: '#FFFFFF',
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
  notice: {
    color: '#047857',
    fontSize: 13,
    fontWeight: '600',
  },
  error: {
    color: '#DC2626',
    fontSize: 13,
  },
  signIn: {
    color: '#2E8BEA',
    fontSize: 14,
    fontWeight: '600',
  },
  signInPlain: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 20,
  },
  signInLink: {
    color: '#2E8BEA',
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  ownerWrap: {
    marginTop: 0,
    marginBottom: 0,
    gap: 0,
  },
  ownerCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 22,
    paddingTop: 10,
    paddingBottom: 4,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  ownerComment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  ownerCommentCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  ownerMeta: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexWrap: 'wrap',
  },
  ownerBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#0F172A',
  },
  ownerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#C9D6E6',
  },
  emptyAvatarText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
  },
  ownerComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
  },
  ownerInput: {
    flex: 1,
    height: 42,
    borderRadius: 999,
    backgroundColor: '#F1F3F6',
    paddingHorizontal: 14,
    fontSize: 13.5,
    color: '#0F172A',
  },
  ownerSend: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#2B8AEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetWrap: {
    flex: 1,
  },
  sheetList: {
    flex: 1,
  },
  sheetListContent: {
    paddingBottom: 12,
  },
  sheetListEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  sheetSpinner: {
    marginTop: 24,
  },
  replyIndent: {
    paddingLeft: 54,
  },
  replyCard: {
    marginLeft: 28,
  },
  replyingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 12,
  },
  replyingText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  replyingCancel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#2B8AEB',
  },
  sheetComment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  sheetCommentCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sheetNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  sheetName: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  sheetTime: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
  },
  sheetBody: {
    fontSize: 13,
    lineHeight: 18.2,
    color: '#0F172A',
  },
  sheetReply: {
    marginTop: 3,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  sheetHeart: {
    paddingTop: 2,
    alignItems: 'center',
  },
  sheetEditInput: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
    color: '#0F172A',
    backgroundColor: '#F8F9FB',
  },
  sheetEditActions: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 4,
  },
  sheetError: {
    color: '#DC2626',
    fontSize: 13,
    paddingHorizontal: 18,
    paddingBottom: 8,
  },
  sheetDock: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E8EE',
  },
  sheetEmojiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  sheetComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  sheetInput: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    backgroundColor: '#F1F3F6',
    paddingHorizontal: 14,
    fontSize: 13,
    color: '#0F172A',
  },
  sheetSend: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#2B8AEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSignIn: {
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  sheetLocked: {
    paddingHorizontal: 18,
    paddingTop: 14,
    fontSize: 13,
    color: '#64748B',
  },
  donorWrap: {
    marginTop: 8,
  },
  donorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 22,
    marginBottom: 10,
  },
  donorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  donorCount: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#EAF3FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donorCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2B8AEB',
  },
  donorNewest: {
    marginLeft: 'auto',
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#F1F3F6',
  },
  donorNewestText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
  donorCommentRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  donorCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E8EE',
    borderRadius: 22,
    paddingTop: 9,
    paddingBottom: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  donorName: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  donorBody: {
    fontSize: 13.5,
    lineHeight: 19.5,
    color: '#0F172A',
  },
  donorReply: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  donorComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
  },
  donorInput: {
    flex: 1,
    height: 42,
    borderRadius: 999,
    backgroundColor: '#F1F3F6',
    paddingHorizontal: 14,
    fontSize: 13.5,
    color: '#0F172A',
  },
});
