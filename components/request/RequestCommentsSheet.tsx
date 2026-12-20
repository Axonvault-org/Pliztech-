import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import SheetCloseIcon from '@/assets/icons/owner-request/sheet-close.svg';
import { RequestCommentsThread } from '@/components/request/RequestCommentsThread';
import { Text } from '@/components/Text';
import { useCurrentUser } from '@/contexts/CurrentUserContext';

type RequestCommentsSheetProps = {
  visible: boolean;
  begId: string;
  approved?: boolean;
  commentCount?: number;
  onClose: () => void;
};

export function RequestCommentsSheet({
  visible,
  begId,
  approved = false,
  commentCount = 0,
  onClose,
}: RequestCommentsSheetProps) {
  const { user } = useCurrentUser();
  const [count, setCount] = useState(commentCount);

  useEffect(() => {
    setCount(commentCount);
  }, [begId, commentCount]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.fill}>
          <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close comments" />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <Text style={styles.title}>Comments</Text>
                <Text style={styles.count}>{count}</Text>
              </View>
              <Pressable
                onPress={onClose}
                style={styles.close}
                accessibilityRole="button"
                accessibilityLabel="Close comments"
              >
                <SheetCloseIcon />
              </Pressable>
            </View>
            <RequestCommentsThread
              begId={begId}
              canCompose={Boolean(user) && approved}
              promptSignIn={!user}
              currentUserId={user?.id}
              appearance="sheet"
              onCountChange={setCount}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
  },
  sheet: {
    height: '72%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.18,
    shadowRadius: 15,
    elevation: 16,
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: '#D5DAE1',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  count: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 1,
  },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F3F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
