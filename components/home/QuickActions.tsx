import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';

import { ActionCard } from './ActionCard';

const HEADING = '#1F2937';

export interface QuickActionsProps {
  onAskForHelp: () => void;
  onBrowseRequests: () => void;
  onCommunityPulse: () => void;
}

export function QuickActions({
  onAskForHelp,
  onBrowseRequests,
  onCommunityPulse,
}: QuickActionsProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Quick Actions</Text>
      <View style={styles.row}>
        <View style={styles.cardWrap}>
          <ActionCard
            icon="heart"
            title="Ask for Help"
            variant="gradient"
            onPress={onAskForHelp}
          />
        </View>
        <View style={styles.cardWrap}>
          <ActionCard
            icon="search"
            title="Browse Requests"
            variant="solid"
            onPress={onBrowseRequests}
          />
        </View>
        <View style={styles.cardWrap}>
          <ActionCard
            icon="pulse-outline"
            title="Community Purse"
            variant="solid"
            onPress={onCommunityPulse}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: HEADING,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  cardWrap: {
    flex: 1,
    minWidth: 0,
  },
});
