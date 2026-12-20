/**
 * Single shared Socket.io client for support chat (admin direct thread).
 * Connect only when authenticated; disconnect on background (FR-9).
 */
import { io, type Socket } from 'socket.io-client';

import { getSocketHttpOrigin } from '@/lib/realtime/socket-url';

const CHAT_EVENTS = [
  'admin_chat_message',
  'admin_chat_message_sent',
  'admin_chat_message_edited',
  'admin_chat_message_deleted',
  'admin_chat_closed',
  'admin_chat_purged',
  'admin_chat_reopened',
  'admin_chat_started',
  'admin_chat_typing',
  'admin_chat_receipt',
] as const;

export type SupportChatSocketEvent = (typeof CHAT_EVENTS)[number];

let socket: Socket | null = null;
let registeredUserId: string | null = null;

export type SupportChatSocketStatus = 'disconnected' | 'connecting' | 'connected';

function attachDefaultListeners(instance: Socket): void {
  instance.on('connect_error', () => {
    /* caller may observe status via getSupportChatSocket */
  });
}

export function getSupportChatSocket(): Socket | null {
  return socket;
}

export function getSupportChatSocketStatus(): SupportChatSocketStatus {
  if (!socket) return 'disconnected';
  if (socket.connected) return 'connected';
  return 'connecting';
}

/**
 * Connect to the API origin and register `userId` in room `user:{userId}`.
 */
export function connectSupportChatSocket(userId: string): Socket {
  if (socket?.connected && registeredUserId === userId) {
    socket.emit('register', userId);
    return socket;
  }

  disconnectSupportChatSocket();

  const instance = io(getSocketHttpOrigin(), {
    path: '/socket.io/',
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  attachDefaultListeners(instance);
  registeredUserId = userId;

  instance.on('connect', () => {
    instance.emit('register', userId);
  });

  socket = instance;
  return instance;
}

export function disconnectSupportChatSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  registeredUserId = null;
}

export function setViewingChatId(chatId: string | null): void {
  const s = socket;
  if (!s?.connected) return;
  s.emit('viewing_chat', chatId);
}

/** PLZ-45: ephemeral typing indicator for the other participant. */
export function emitSupportChatTyping(chatId: string, typing: boolean): void {
  const s = socket;
  if (!s?.connected || !chatId) return;
  s.emit('admin_chat_typing', { chatId, typing });
}

export function subscribeSupportChatSocket(
  handlers: Partial<Record<SupportChatSocketEvent, (payload: unknown) => void>>
): () => void {
  const s = socket;
  if (!s) return () => {};

  const entries = Object.entries(handlers).filter(
    (e): e is [SupportChatSocketEvent, (payload: unknown) => void] =>
      typeof e[1] === 'function'
  );

  for (const [ev, fn] of entries) {
    s.on(ev, fn);
  }

  return () => {
    for (const [ev, fn] of entries) {
      s.off(ev, fn);
    }
  };
}
