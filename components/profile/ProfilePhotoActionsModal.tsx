import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

type ProfilePhotoActionsModalProps = {
  visible: boolean;
  canRemove: boolean;
  busy: boolean;
  onUpload: () => void;
  onRemove: () => void;
  onClose: () => void;
};

export function ProfilePhotoActionsModal({
  visible,
  canRemove,
  busy,
  onUpload,
  onRemove,
  onClose,
}: ProfilePhotoActionsModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.layer}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : onClose} accessibilityLabel="Close" />
        <View style={styles.dialog}>
          <Text style={styles.title}>Profile picture</Text>
          <Text style={styles.message}>
            {canRemove
              ? 'Upload a new photo, or remove the one you have now.'
              : 'Choose a photo from your library.'}
          </Text>
          <Pressable
            style={({ pressed }) => [styles.option, pressed && !busy && styles.pressed]}
            onPress={onUpload}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Upload a picture"
          >
            <Text style={styles.optionText}>Upload a picture</Text>
          </Pressable>
          {canRemove ? (
            <Pressable
              style={({ pressed }) => [styles.option, pressed && !busy && styles.pressed]}
              onPress={onRemove}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Remove profile picture"
            >
              <Text style={styles.removeText}>Remove profile picture</Text>
            </Pressable>
          ) : null}
          {busy ? <ActivityIndicator color="#2E8BEA" style={styles.busy} /> : null}
          <Pressable
            style={({ pressed }) => [styles.cancel, pressed && !busy && styles.pressed]}
            onPress={onClose}
            disabled={busy}
            accessibilityRole="button"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
  },
  dialog: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    zIndex: 2,
    position: 'relative',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1F2937',
  },
  message: {
    marginTop: 6,
    marginBottom: 16,
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
  },
  option: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
    marginBottom: 8,
  },
  optionText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
  },
  removeText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#DC2626',
  },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: 4,
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6B7280',
  },
  busy: {
    marginTop: 4,
  },
  pressed: {
    opacity: 0.85,
  },
});
