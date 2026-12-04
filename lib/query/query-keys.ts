export const queryKeys = {
  me: ['me'] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  supportUnreadCount: ['support', 'unread-count'] as const,
  supportChats: ['support', 'chats'] as const,
  supportBroadcasts: (params: { page: number; limit: number }) =>
    ['support', 'broadcasts', params] as const,
  supportChatMessages: (chatId: string, page: number, limit: number) =>
    ['support', 'chat-messages', chatId, page, limit] as const,
  /** Ephemeral: other party typing in thread (PLZ-45). */
  supportChatTyping: (chatId: string) => ['support', 'typing', chatId] as const,
  profilePicture: ['profile-picture'] as const,
  begsFeed: (params: { page: number; limit: number; category?: string }) =>
    ['begs', 'feed', params] as const,
  begDetail: (begId: string) => ['begs', 'detail', begId] as const,
  begReactions: (begId: string) => ['begs', 'reactions', begId] as const,
  begDonations: (begId: string, params: { page: number; limit: number }) =>
    ['donations', 'beg', begId, params] as const,
  trendingBegs: (limit: number) => ['begs', 'trending', limit] as const,
  hiddenBegIds: ['safety', 'hidden-beg-ids'] as const,
  blockedUserIds: ['safety', 'blocked-user-ids'] as const,
  myDonations: (params: { page: number; limit: number }) =>
    ['donations', 'mine', params] as const,
};
