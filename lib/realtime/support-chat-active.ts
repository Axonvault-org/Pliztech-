/** Which admin chat thread the user has open (for viewing_chat socket hint). */

let activeChatId: string | null = null;

export function setActiveSupportChatId(chatId: string | null): void {
  activeChatId = chatId;
}

export function getActiveSupportChatId(): string | null {
  return activeChatId;
}
