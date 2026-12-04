import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

const NAVY = '#0F172A';
const MUTED = '#64748B';
const BLUE = '#2B8AEB';

export interface RequestLimitAlertProps {
  limit: string;
  badgeLabel?: string;
  message?: string;
  /** 0–100 fill of the trust progress bar. */
  progress?: number;
  loading?: boolean;
}

export function RequestLimitAlert({
  limit,
  badgeLabel,
  message,
  progress = 0,
  loading = false,
}: RequestLimitAlertProps) {
  const fill = Math.max(0, Math.min(100, progress));
  const headline = loading
    ? 'Checking your request limit…'
    : limit
      ? `You can request up to ${limit}`
      : 'Trust limit unavailable';

  return (
    <View style={styles.card}>
      <View style={styles.mark}>
        <Text style={styles.markText}>!</Text>
      </View>
      <View style={styles.copy}>
        <Text style={styles.limit}>{headline}</Text>
        {badgeLabel ? (
          <View style={styles.badge}>
            <Text style={styles.badgeCheck}>✓</Text>
            <Text style={styles.badgeText}>{badgeLabel}</Text>
          </View>
        ) : null}
        {limit ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${fill}%` }]} />
          </View>
        ) : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#F5F7FA',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E5E8EE',
    paddingTop: 18,
    paddingBottom: 16,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  copy: {
    flex: 1,
  },
  limit: {
    fontSize: 15,
    fontWeight: '700',
    color: NAVY,
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#D6F5E5',
  },
  badgeCheck: {
    fontSize: 11,
    color: '#0B6B45',
    fontWeight: '700',
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#0B6B45',
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E3E7ED',
    marginTop: 12,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: BLUE,
  },
  message: {
    marginTop: 8,
    fontSize: 12.5,
    lineHeight: 17.5,
    color: MUTED,
  },
});
