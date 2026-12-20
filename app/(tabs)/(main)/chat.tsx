import { useNavigation } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { AdminMessagesScreen } from '../admin-messages';

export default function ChatTabScreen() {
  const navigation = useNavigation();

  const setThreadOpen = useCallback(
    (isOpen: boolean) => {
      navigation.setOptions({
        tabBarStyle: isOpen ? { display: 'none' } : undefined,
      });
    },
    [navigation]
  );

  useEffect(
    () => () => {
      navigation.setOptions({ tabBarStyle: undefined });
    },
    [navigation]
  );

  return (
    <AdminMessagesScreen
      showInboxBack={false}
      includeBottomSafeArea={false}
      onThreadOpenChange={setThreadOpen}
    />
  );
}
