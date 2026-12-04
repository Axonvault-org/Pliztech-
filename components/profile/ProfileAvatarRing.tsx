import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { CTA_COLORS } from '@/constants/cta-buttons';

const BORDER = 3;
const GAP = 3;

const RING_COLORS = [CTA_COLORS.blueStart, '#7C5CFF', CTA_COLORS.blueEnd] as const;

type ProfileAvatarRingProps = {
  /** Diameter of the photo or initials circle inside the ring. */
  imageSize: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Matches the surface behind the avatar so the gap reads as space. */
  gapColor?: string;
};

export function ProfileAvatarRing({
  imageSize,
  children,
  style,
  gapColor = '#FFFFFF',
}: ProfileAvatarRingProps) {
  const outer = imageSize + (BORDER + GAP) * 2;
  const inner = imageSize + GAP * 2;

  return (
    <LinearGradient
      colors={RING_COLORS}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.ring, { width: outer, height: outer, borderRadius: outer / 2 }, style]}
    >
      <View
        style={[
          styles.gap,
          {
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            backgroundColor: gapColor,
          },
        ]}
      >
        {children}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  ring: {
    padding: BORDER,
    overflow: 'hidden',
  },
  gap: {
    padding: GAP,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
