import { type QueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query/query-keys';

/**
 * Invalidate support chat React Query caches when a push arrives in foreground
 * or after cold start navigation.
 */
export function invalidateSupportFromPushData(
  queryClient: QueryClient,
  data: Record<string, unknown> | undefined
): void {
  if (!data || typeof data !== 'object') return;

  const type = data.type;
  const typeStr = typeof type === 'string' ? type : '';

  const chatIdRaw = data.chatId ?? data.chat_id;
  const chatId = typeof chatIdRaw === 'string' ? chatIdRaw : null;

  if (
    typeStr === 'admin_chat_message' ||
    typeStr === 'admin_chat_started' ||
    typeStr === 'user_support_chat_started' ||
    typeStr === 'admin_chat_closed' ||
    typeStr === 'admin_chat_reopened' ||
    chatId
  ) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.supportChats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
    if (chatId) {
      void queryClient.invalidateQueries({
        queryKey: ['support', 'chat-messages', chatId],
        exact: false,
      });
    }
  }

  if (typeStr === 'admin_broadcast' || data.broadcastId || data.broadcast_id) {
    void queryClient.invalidateQueries({ queryKey: ['support', 'broadcasts'], exact: false });
    void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
  }
}
