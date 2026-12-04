import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

/** Shown when the requester has completed identity verification. */
export function IdentityVerifiedBadge() {
  return (
    <View style={styles.pill} accessibilityRole="text" accessibilityLabel="Identity verified">
      <Ionicons name="checkmark" size={11} color="#1D4ED8" />
      <Text style={styles.text}>Verified</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    height: 19,
    paddingHorizontal: 7,
    borderRadius: 999,
    backgroundColor: '#DBEAFE',
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1D4ED8',
  },
});
