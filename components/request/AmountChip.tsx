import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/Text';

export interface AmountChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Merged onto the chip (e.g. `{ flex: 1 }` for a single row). */
  style?: StyleProp<ViewStyle>;
}

export function AmountChip({ label, selected, onPress, style }: AmountChipProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected, style]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    width: '100%',
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: {
    borderColor: '#2B8AEB',
    backgroundColor: '#EAF3FE',
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  labelSelected: {
    color: '#2B8AEB',
  },
});
