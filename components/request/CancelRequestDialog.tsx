import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

const NOTES = [
  {
    key: 'review',
    bg: '#FEEDEC',
    icon: 'close' as const,
    color: '#E5383B',
    text: 'It stops being reviewed and can’t receive donations.',
  },
  {
    key: 'final',
    bg: '#E6F0FF',
    glyph: '!',
    color: '#2B7FE0',
    text: 'You can’t edit it or bring it back after cancelling.',
  },
  {
    key: 'history',
    bg: '#F2F4F7',
    icon: 'list' as const,
    color: '#667085',
    text: 'It’s saved in your request history.',
  },
];

export function CancelRequestDialog({
  visible,
  busy,
  onKeep,
  onConfirm,
}: {
  visible: boolean;
  busy?: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onKeep}>
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={busy ? undefined : onKeep}
          accessibilityLabel="Keep request"
        />
        <View style={styles.dialog} accessibilityRole="alert">
          <View style={styles.badge}>
            <Ionicons name="ban-outline" size={26} color="#E5383B" />
          </View>
          <Text style={styles.title}>Cancel this request?</Text>
          <View style={styles.notes}>
            {NOTES.map((note) => (
              <View key={note.key} style={styles.noteRow}>
                <View style={[styles.noteIcon, { backgroundColor: note.bg }]}>
                  {'glyph' in note ? (
                    <Text style={[styles.noteGlyph, { color: note.color }]}>{note.glyph}</Text>
                  ) : (
                    <Ionicons name={note.icon} size={14} color={note.color} />
                  )}
                </View>
                <Text style={styles.noteText}>{note.text}</Text>
              </View>
            ))}
          </View>
          <View style={styles.actions}>
            <Pressable
              style={styles.keep}
              onPress={onKeep}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Keep request"
            >
              <Text style={styles.keepLabel}>Keep request</Text>
            </Pressable>
            <Pressable
              style={styles.cancel}
              onPress={onConfirm}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Yes, cancel"
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.cancelLabel}>Yes, cancel</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function CancelWithDonationsDialog({
  visible,
  amountRaised,
  onClose,
  onMarkFulfilled,
}: {
  visible: boolean;
  amountRaised: number;
  onClose: () => void;
  onMarkFulfilled: () => void;
}) {
  const given = `₦${Math.max(0, Math.round(amountRaised)).toLocaleString()}`;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.donationsDialog} accessibilityRole="alert">
          <View style={styles.infoBadge}>
            <Text style={styles.infoGlyph}>i</Text>
          </View>
          <Text style={styles.title}>This request has donations</Text>
          <Text style={styles.donationsCopy}>
            {given} has already been given. To keep those donations on record, mark the request as fulfilled instead of cancelling it.
          </Text>
          <Pressable
            onPress={onMarkFulfilled}
            accessibilityRole="button"
            accessibilityLabel="Mark as fulfilled"
            style={styles.donationsPrimaryWrap}
          >
            <LinearGradient
              colors={['#2B7FE0', '#16284A']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.donationsPrimary}
            >
              <Text style={styles.donationsPrimaryLabel}>Mark as fulfilled</Text>
            </LinearGradient>
          </Pressable>
          <Pressable
            style={styles.donationsClose}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text style={styles.keepLabel}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  dialog: {
    zIndex: 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 14,
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 12,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FEEDEC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#101828',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  notes: {
    alignSelf: 'stretch',
    gap: 10,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  noteIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteGlyph: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 14,
  },
  noteText: {
    flex: 1,
    paddingTop: 3,
    fontSize: 12,
    lineHeight: 18,
    color: '#475467',
  },
  actions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    paddingTop: 2,
  },
  keep: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#101828',
  },
  cancel: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#E5383B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  donationsDialog: {
    zIndex: 2,
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingTop: 24,
    paddingBottom: 22,
    paddingHorizontal: 22,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  infoBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFF4E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoGlyph: {
    fontSize: 20,
    lineHeight: 20,
    fontWeight: '700',
    color: '#B45309',
  },
  donationsCopy: {
    fontSize: 13,
    lineHeight: 20,
    color: '#667085',
    textAlign: 'center',
    paddingBottom: 10,
  },
  donationsPrimaryWrap: {
    alignSelf: 'stretch',
  },
  donationsPrimary: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donationsPrimaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  donationsClose: {
    alignSelf: 'stretch',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
