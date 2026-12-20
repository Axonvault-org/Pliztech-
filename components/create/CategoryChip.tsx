import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

const NAVY = '#0F172A';
const BLUE = '#2B8AEB';
const BORDER = '#E5E8EE';

export interface CategoryChipProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  iconColor: string;
  selected?: boolean;
  onPress: () => void;
}

export function CategoryChip({
  label,
  icon,
  iconBg,
  iconColor,
  selected,
  onPress,
}: CategoryChipProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
    >
      <View style={[styles.iconCircle, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={18} color={iconColor} />
      </View>
      <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={2}>
        {label}
      </Text>
      {selected ? (
        <View style={styles.check}>
          <Ionicons name="checkmark" size={13} color="#FFFFFF" />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    width: '48.5%',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 9,
    paddingRight: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FFFFFF',
    marginTop: 8,
  },
  chipSelected: {
    borderColor: BLUE,
    backgroundColor: '#EAF3FE',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
    color: NAVY,
  },
  labelSelected: {
    color: BLUE,
  },
  check: {
    position: 'absolute',
    top: -6,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: BLUE,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
