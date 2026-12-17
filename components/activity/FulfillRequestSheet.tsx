import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/Text';
import CheckIcon from '@/assets/icons/activity-menu/check.svg';
import SuccessCheckIcon from '@/assets/icons/activity-menu/success-check.svg';
import type { FulfillReason } from '@/lib/api/beg';

const REASONS: { id: FulfillReason; label: string }[] = [
  { id: 'outside_help', label: 'Got help outside Plz' },
  { id: 'another_way', label: 'Found another way to meet my need' },
  { id: 'partial', label: 'No longer need the full amount' },
  { id: 'other', label: 'Something else' },
];

function formatNaira(amount: number) {
  return `₦${Math.max(0, Math.round(amount)).toLocaleString()}`;
}

export function FulfillRequestSheet({
  visible,
  step,
  amountRaised,
  busy,
  onClose,
  onConfirm,
  onDone,
  onWithdraw,
}: {
  visible: boolean;
  step: 'reason' | 'success';
  amountRaised: number;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (reason: FulfillReason, note: string) => void;
  onDone: () => void;
  onWithdraw: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState<FulfillReason>('outside_help');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (visible && step === 'reason') {
      setReason('outside_help');
      setNote('');
    }
  }, [step, visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={step === 'success' ? onDone : onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.overlay}
          onPress={step === 'success' ? onDone : onClose}
          accessibilityLabel={step === 'success' ? 'Go to my requests' : 'Not now'}
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(24, insets.bottom) }]}>
          <View style={styles.handle} />
          {step === 'reason' ? (
            <>
              <Text style={styles.title}>Mark as fulfilled</Text>
              <Text style={styles.subtitle}>
                Tell us why. It helps us understand how Plz is helping people.
              </Text>
              {REASONS.map((option) => {
                const selected = reason === option.id;
                return (
                  <Pressable
                    key={option.id}
                    style={[styles.option, selected && styles.optionSelected]}
                    onPress={() => {
                      setReason(option.id);
                      if (option.id !== 'other') setNote('');
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
                      {option.label}
                    </Text>
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected ? <CheckIcon /> : null}
                    </View>
                  </Pressable>
                );
              })}
              {reason === 'other' ? (
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Add a short note (optional)"
                  placeholderTextColor="#98A2B3"
                  style={styles.note}
                  maxLength={200}
                  editable={!busy}
                  autoFocus
                />
              ) : null}
              <Pressable
                onPress={() => onConfirm(reason, reason === 'other' ? note : '')}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Mark as fulfilled"
              >
                <LinearGradient
                  colors={['#2B7FE0', '#16284A']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.primary}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryLabel}>Mark as fulfilled</Text>
                  )}
                </LinearGradient>
              </Pressable>
              <Pressable onPress={onClose} disabled={busy} accessibilityRole="button" style={styles.dismiss}>
                <Text style={styles.dismissLabel}>Not now</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.successBody}>
                <LinearGradient
                  colors={['#2B7FE0', '#16284A']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.successBadge}
                >
                  <SuccessCheckIcon />
                </LinearGradient>
                <Text style={styles.successTitle}>Request marked as fulfilled</Text>
                <Text style={styles.successCopy}>
                  New donations have stopped. The {formatNaira(amountRaised)} raised is saved in your dashboard.
                </Text>
              </View>
              <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel="Go to my requests">
                <LinearGradient
                  colors={['#2B7FE0', '#16284A']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.primary}
                >
                  <Text style={styles.primaryLabel}>Go to my requests</Text>
                </LinearGradient>
              </Pressable>
              <Pressable
                onPress={onWithdraw}
                disabled={amountRaised <= 0}
                accessibilityRole="button"
                accessibilityState={{ disabled: amountRaised <= 0 }}
                style={[styles.secondary, amountRaised <= 0 && styles.secondaryDisabled]}
              >
                <Text style={styles.secondaryLabel}>Withdraw funds</Text>
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
  },
  sheet: {
    zIndex: 2,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.18,
    shadowRadius: 15,
    elevation: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D0D5DD',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    color: '#101828',
  },
  subtitle: {
    marginTop: 4,
    marginBottom: 14,
    fontSize: 12,
    lineHeight: 18,
    color: '#667085',
  },
  option: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EAECF0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 15,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  optionSelected: {
    backgroundColor: '#F5F9FF',
    borderColor: '#2B7FE0',
  },
  optionLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: '#101828',
  },
  optionLabelSelected: {
    fontWeight: '600',
    color: '#2B8AEB',
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#2B8AEB',
    backgroundColor: '#2B8AEB',
  },
  note: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EAECF0',
    paddingHorizontal: 15,
    marginBottom: 16,
    fontSize: 13,
    color: '#101828',
  },
  primary: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#16284A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  primaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  dismiss: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 4,
  },
  dismissLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#667085',
  },
  successBody: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
    gap: 8,
  },
  successBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#101828',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  successCopy: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 8,
  },
  secondary: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#F2F4F7',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  secondaryDisabled: {
    opacity: 0.45,
  },
  secondaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#101828',
  },
});
