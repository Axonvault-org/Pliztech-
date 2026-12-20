import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

type VerifiedByPlzBadgeProps = {
  compact?: boolean;
};

export function VerifiedByPlzBadge({ compact = false }: VerifiedByPlzBadgeProps) {
  return (
    <View
      style={[styles.badge, compact && styles.badgeCompact]}
      accessibilityRole="text"
      accessibilityLabel="Verified request"
    >
      <Ionicons name="checkmark" size={compact ? 11 : 13} color="#0B6B45" />
      <Text style={[styles.text, compact && styles.textCompact]}>Verified Request</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    height: 22,
    backgroundColor: '#D6F5E5',
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  badgeCompact: {
    height: 19,
    paddingHorizontal: 7,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0B6B45',
  },
  textCompact: {
    fontSize: 11,
  },
});
