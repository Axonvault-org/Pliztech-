import { router } from 'expo-router';
import { useEffect } from 'react';

import { communityStoriesHref } from '@/lib/navigation/community-stories';

/** Older community-stories route. The stories list now lives on Activity. */
export default function StoriesFeedScreen() {
  useEffect(() => {
    router.replace(communityStoriesHref);
  }, []);

  return null;
}
