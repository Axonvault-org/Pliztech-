import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

const BONE = ['#E6EAF0', '#F3F5F8', '#E6EAF0'] as const;

function Bone({
  style,
  shimmer,
}: {
  style: StyleProp<ViewStyle>;
  shimmer: Animated.AnimatedInterpolation<number>;
}) {
  return (
    <View style={[styles.bone, style]}>
      <Animated.View style={[styles.sheen, { transform: [{ translateX: shimmer }] }]}>
        <LinearGradient
          colors={[...BONE]}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

function SkeletonCard({ shimmer }: { shimmer: Animated.AnimatedInterpolation<number> }) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Bone shimmer={shimmer} style={styles.avatar} />
        <View style={styles.identity}>
          <Bone shimmer={shimmer} style={styles.name} />
          <Bone shimmer={shimmer} style={styles.meta} />
        </View>
      </View>
      <Bone shimmer={shimmer} style={styles.line} />
      <Bone shimmer={shimmer} style={styles.line} />
      <Bone shimmer={shimmer} style={styles.lineShort} />
      <Bone shimmer={shimmer} style={styles.footerLine} />
    </View>
  );
}

export function StoryCardSkeleton() {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      })
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);

  const shimmer = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-160, 220],
  });

  return (
    <View style={styles.list} accessibilityRole="progressbar" accessibilityLabel="Loading stories">
      <SkeletonCard shimmer={shimmer} />
      <SkeletonCard shimmer={shimmer} />
      <SkeletonCard shimmer={shimmer} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 14,
  },
  card: {
    height: 180,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    paddingTop: 16,
    paddingHorizontal: 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  bone: {
    backgroundColor: '#E6EAF0',
    overflow: 'hidden',
  },
  sheen: {
    width: 140,
    height: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 8,
    marginBottom: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  identity: {
    gap: 8,
  },
  name: {
    width: 120,
    height: 14,
    borderRadius: 8,
  },
  meta: {
    width: 90,
    height: 12,
    borderRadius: 8,
  },
  line: {
    height: 14,
    borderRadius: 8,
    marginBottom: 8,
  },
  lineShort: {
    width: '72%',
    height: 14,
    borderRadius: 8,
    marginBottom: 18,
  },
  footerLine: {
    width: '55%',
    height: 14,
    borderRadius: 8,
  },
});
