import { StyleSheet, View } from 'react-native';

/** Figma loading message state: incoming, outgoing, then two support bubbles. */
export function ChatMessageSkeleton() {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.avatar} />
        <View style={[styles.bone, styles.incomingTall]} />
      </View>
      <View style={styles.outgoingWrap}>
        <View style={[styles.bone, styles.outgoingShort]} />
      </View>
      <View style={styles.followWrap}>
        <View style={styles.row}>
          <View style={styles.avatar} />
          <View style={[styles.boneLight, styles.incomingMid]} />
        </View>
      </View>
      <View style={styles.continuationWrap}>
        <View style={[styles.boneLight, styles.continuation]} />
      </View>
    </View>
  );
}

const incomingTail = {
  borderTopLeftRadius: 22,
  borderTopRightRadius: 22,
  borderBottomRightRadius: 22,
  borderBottomLeftRadius: 6,
} as const;

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#E3E7ED',
  },
  bone: {
    backgroundColor: '#E6EAF0',
    maxWidth: 292,
  },
  boneLight: {
    backgroundColor: '#F0F2F6',
    borderWidth: 1,
    borderColor: '#E5E8EE',
    maxWidth: 292,
  },
  incomingTall: {
    width: 250,
    height: 92,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderBottomRightRadius: 26,
    borderBottomLeftRadius: 6,
  },
  outgoingWrap: {
    alignItems: 'flex-end',
    paddingTop: 12,
  },
  outgoingShort: {
    width: 200,
    height: 44,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 6,
    borderBottomLeftRadius: 22,
  },
  followWrap: {
    paddingTop: 10,
  },
  incomingMid: {
    width: 260,
    height: 70,
    ...incomingTail,
  },
  continuationWrap: {
    paddingTop: 10,
    paddingLeft: 38,
    paddingRight: 100,
  },
  continuation: {
    width: 220,
    height: 50,
    ...incomingTail,
  },
});
