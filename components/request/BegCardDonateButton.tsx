import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/Text';

const BRAND_BLUE = '#2B8AEB';

export type BegCardActionButtonProps = {
  begId: string;
  recipientName?: string;
  /** Donate for others; View opens your own request detail. */
  variant?: 'donate' | 'view';
};

/**
 * Compact CTA for beg feed cards — bottom-right donate or view (owner).
 */
export function BegCardDonateButton({
  begId,
  recipientName,
  variant = 'donate',
}: BegCardActionButtonProps) {
  const isView = variant === 'view';

  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        pressed && styles.buttonPressed,
      ]}
      onPress={() =>
        router.push({
          pathname: '/(tabs)/request/[id]',
          params: isView ? { id: begId } : { id: begId, donate: '1' },
        })
      }
      accessibilityRole="button"
      accessibilityLabel={
        isView
          ? 'View your request'
          : recipientName
            ? `Donate to ${recipientName}`
            : 'Donate to this request'
      }
    >
      <Ionicons
        name={isView ? 'eye-outline' : 'heart-outline'}
        size={15}
        color="#FFFFFF"
      />
      <Text style={styles.label}>
        {isView ? 'View' : 'Donate'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: BRAND_BLUE,
  },
  buttonPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.98 }],
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
