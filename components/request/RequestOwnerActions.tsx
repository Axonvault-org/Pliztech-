import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import { CancelRequestDialog } from '@/components/request/CancelRequestDialog';
import { Text } from '@/components/Text';
import { cancelOwnBeg, deleteOwnBeg, setOwnBegReshare } from '@/lib/api/beg';
import { formatPlizApiErrorForUser } from '@/lib/api/types';
import { getAccessTokenOrTryRefresh } from '@/lib/auth/session-expired';

type RequestOwnerActionsProps = {
  begId: string;
  canEdit: boolean;
  canCancel: boolean;
  allowReshare: boolean;
  canToggleReshare: boolean;
  onChanged: () => void;
  onDeleted: () => void;
  onReshareChanged: (enabled: boolean) => void;
};

export function RequestOwnerActions({
  begId,
  canEdit,
  canCancel,
  allowReshare,
  canToggleReshare,
  onChanged,
  onDeleted,
  onReshareChanged,
}: RequestOwnerActionsProps) {
  const [busy, setBusy] = useState<'cancel' | 'delete' | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reshareOn, setReshareOn] = useState(allowReshare);
  const resharePending = useRef<boolean | null>(null);

  useEffect(() => {
    if (resharePending.current == null || allowReshare === resharePending.current) {
      resharePending.current = null;
      setReshareOn(allowReshare);
    }
  }, [allowReshare]);

  const onEdit = () => {
    router.push({
      pathname: '/(tabs)/(main)/create',
      params: { editId: begId },
    });
  };

  const onCancel = () => {
    setCancelOpen(true);
  };

  const onDelete = () => {
    Alert.alert(
      'Delete this request?',
      'It will disappear for everyone. Donations already made are held for review and are not paid out to you.',
      [
        { text: 'Keep request', style: 'cancel' },
        {
          text: 'Delete request',
          style: 'destructive',
          onPress: () => void run('delete', deleteOwnBeg, onDeleted),
        },
      ]
    );
  };

  const run = async (
    kind: 'cancel' | 'delete',
    action: (token: string, id: string) => Promise<string>,
    done: () => void
  ) => {
    setBusy(kind);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      await action(token, begId);
      if (kind === 'cancel') {
        done();
        return;
      }
      Alert.alert('Request deleted', 'This request has been deleted.', [
        { text: 'OK', onPress: done },
      ]);
    } catch (error) {
      Alert.alert(
        kind === 'delete' ? 'Could not delete' : 'Could not cancel',
        formatPlizApiErrorForUser(error)
      );
    } finally {
      setBusy(null);
    }
  };

  const onToggleReshare = async (enabled: boolean) => {
    if (resharePending.current != null) return;
    resharePending.current = enabled;
    setReshareOn(enabled);
    try {
      const token = await getAccessTokenOrTryRefresh();
      if (!token) {
        resharePending.current = null;
        setReshareOn(allowReshare);
        Alert.alert('Sign in required', 'Please log in and try again.');
        return;
      }
      const saved = await setOwnBegReshare(token, begId, enabled);
      resharePending.current = saved;
      setReshareOn(saved);
      onReshareChanged(saved);
    } catch (error) {
      resharePending.current = null;
      setReshareOn(allowReshare);
      Alert.alert('Could not update sharing', formatPlizApiErrorForUser(error));
    }
  };

  return (
    <View style={styles.row}>
      <CancelRequestDialog
        visible={cancelOpen}
        busy={busy === 'cancel'}
        onKeep={() => {
          if (busy === 'cancel') return;
          setCancelOpen(false);
        }}
        onConfirm={() => {
          void run('cancel', cancelOwnBeg, () => {
            setCancelOpen(false);
            onChanged();
          });
        }}
      />
      {canEdit ? (
        <Pressable onPress={onEdit} disabled={busy != null} accessibilityRole="button">
          <Text style={styles.link}>Edit</Text>
        </Pressable>
      ) : null}
      {canCancel ? (
        <Pressable onPress={onCancel} disabled={busy != null} accessibilityRole="button">
          <Text style={styles.link}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel request'}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={onDelete} disabled={busy != null} accessibilityRole="button">
        <Text style={styles.danger}>{busy === 'delete' ? 'Deleting…' : 'Delete'}</Text>
      </Pressable>
      {canToggleReshare ? (
        <Pressable
          style={styles.reshare}
          onPress={() => void onToggleReshare(!reshareOn)}
          accessibilityRole="switch"
          accessibilityState={{ checked: reshareOn }}
          accessibilityLabel="Let others share this request"
        >
          <View style={styles.reshareCopy}>
            <Text style={styles.reshareTitle}>Let others share this request</Text>
            <Text style={styles.reshareHint}>
              You can always share your own approved request. Turn this off to stop other people
              from sharing it.
            </Text>
          </View>
          <Switch
            value={reshareOn}
            onValueChange={(value) => void onToggleReshare(value)}
            trackColor={{ false: '#94A3B8', true: '#2B8AEB' }}
            thumbColor="#FFFFFF"
            ios_backgroundColor="#94A3B8"
            pointerEvents="none"
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 16,
  },
  link: {
    color: '#2E8BEA',
    fontSize: 15,
    fontWeight: '600',
  },
  danger: {
    color: '#DC2626',
    fontSize: 15,
    fontWeight: '600',
  },
  reshare: {
    flexBasis: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 8,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F8FBFF',
  },
  reshareCopy: {
    flex: 1,
  },
  reshareTitle: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
  },
  reshareHint: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
});
