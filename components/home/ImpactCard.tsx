import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';

import ChartIcon from '@/assets/icons/impact/chart.svg';
import PeopleIcon from '@/assets/icons/impact/people.svg';
import TrendIcon from '@/assets/icons/impact/trend.svg';
import WalletIcon from '@/assets/icons/impact/wallet.svg';
import WithdrawIcon from '@/assets/icons/impact/withdraw.svg';
import { Text } from '@/components/Text';

const GRADIENT_COLORS = ['#2B8AEB', '#1F4F8F', '#1B2A4A'] as const;

export interface ImpactCardProps {
  availableToWithdraw: number;
  totalGiven: number;
  peopleHelped: number;
  onWithdraw: () => void;
}

function formatNaira(amount: number) {
  return `₦${amount.toLocaleString()}`;
}

export function ImpactCard({
  availableToWithdraw,
  totalGiven,
  peopleHelped,
  onWithdraw,
}: ImpactCardProps) {
  return (
    <LinearGradient
      colors={[...GRADIENT_COLORS]}
      locations={[0, 0.5, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <ChartIcon />
        </View>
        <Text style={styles.title}>Your Impact</Text>
      </View>

      <View style={styles.heroRow}>
        <View style={styles.heroCopy}>
          <View style={styles.labelRow}>
            <WalletIcon />
            <Text style={styles.label}>Available to withdraw</Text>
          </View>
          <Text style={styles.heroValue}>{formatNaira(availableToWithdraw)}</Text>
        </View>
        <Pressable
          onPress={onWithdraw}
          style={({ pressed }) => [styles.withdrawButton, pressed && styles.withdrawPressed]}
          accessibilityRole="button"
          accessibilityLabel="Withdraw"
        >
          <WithdrawIcon />
          <Text style={styles.withdrawText}>Withdraw</Text>
        </Pressable>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <View style={styles.labelRow}>
            <TrendIcon />
            <Text style={styles.label}>Total Given</Text>
          </View>
          <Text style={styles.statValue}>{formatNaira(totalGiven)}</Text>
        </View>
        <View style={styles.stat}>
          <View style={styles.labelRow}>
            <PeopleIcon />
            <Text style={styles.label}>People Helped</Text>
          </View>
          <Text style={styles.statValue}>{peopleHelped}</Text>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    paddingTop: 21,
    paddingBottom: 16,
    paddingHorizontal: 16,
    marginBottom: 24,
    gap: 12,
    shadowColor: '#1B2A4A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroCopy: {
    flex: 1,
    gap: 2,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    opacity: 0.85,
  },
  label: {
    fontSize: 12,
    fontWeight: '400',
    color: '#FFFFFF',
  },
  heroValue: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  withdrawButton: {
    width: 110,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  withdrawPressed: {
    opacity: 0.85,
  },
  withdrawText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2B8AEB',
  },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.25)',
    paddingTop: 11,
    marginTop: 4,
  },
  stat: {
    flex: 1,
    gap: 3,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
