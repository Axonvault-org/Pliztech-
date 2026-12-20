import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { useCurrentUser } from '@/contexts/CurrentUserContext';
import type { AdminChatMessage, AdminChatSummary } from '@/lib/api/admin-chat';
import { queryKeys } from '@/lib/query/query-keys';
import { getActiveSupportChatId } from '@/lib/realtime/support-chat-active';
import {
  connectSupportChatSocket,
  disconnectSupportChatSocket,
  setViewingChatId,
  subscribeSupportChatSocket,
} from '@/lib/realtime/support-chat-socket';

type SocketMsg = { id?: string; chatId?: string; createdAt?: string; content?: string };

function isSocketMsg(v: unknown): v is SocketMsg {
  return typeof v === 'object' && v !== null && 'id' in v;
}

function mergeMessageList(prev: AdminChatMessage[], next: AdminChatMessage): AdminChatMessage[] {
  // If the server message arrives over the socket while an optimistic row still exists,
  // we can temporarily have two rows for the same send (temp-* + real UUID). Prefer the
  // real id and drop the matching optimistic placeholder.
  let base = prev;
  if (next.senderType === 'user' && next.id && !String(next.id).startsWith('temp-')) {
    base = prev.filter((m) => {
      if (m.id === next.id) return true;
      if (!String(m.id).startsWith('temp-')) return true;
      if (m.senderType !== 'user') return true;
      if (m.content.trim() !== next.content.trim()) return true;
      const da = Date.parse(m.createdAt);
      const db = Date.parse(next.createdAt);
      if (Number.isNaN(da) || Number.isNaN(db)) return true;
      if (Math.abs(da - db) > 120_000) return true;
      return false;
    });
  }

  const idx = base.findIndex((m) => m.id === next.id);
  if (idx >= 0) {
    const copy = [...base];
    copy[idx] = next;
    return copy;
  }
  return [...base, next].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );
}

/**
 * Maintains Socket.io for support chat while the app is foregrounded (FR-9).
 */
export function SupportChatSocketBridge() {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const typingClearTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const prev = appState.current;
      appState.current = next;

      if (!user?.id) return;

      if (prev.match(/active|inactive/) && next === 'background') {
        disconnectSupportChatSocket();
        return;
      }

      if (next === 'active') {
        connectSupportChatSocket(user.id);
        setViewingChatId(getActiveSupportChatId());
        void queryClient.invalidateQueries({ queryKey: queryKeys.supportChats });
        void queryClient.invalidateQueries({ queryKey: ['support', 'broadcasts'], exact: false });
        void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
        const open = getActiveSupportChatId();
        if (open) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.supportChatMessages(open, 1, 50),
          });
        }
      }
    });

    return () => sub.remove();
  }, [queryClient, user?.id]);

  useEffect(() => {
    if (!user?.id) {
      disconnectSupportChatSocket();
      return;
    }

    if (appState.current === 'background') {
      return;
    }

    connectSupportChatSocket(user.id);

    const messagesKey = (chatId: string) => queryKeys.supportChatMessages(chatId, 1, 50);

    const applyMessage = (payload: unknown, isIncomingForPeer: boolean) => {
      const p = payload as { chatId?: string; message?: unknown };
      const chatId = typeof p.chatId === 'string' ? p.chatId : '';
      const raw = p.message;
      if (!chatId || !isSocketMsg(raw) || !raw.id || !raw.createdAt || !raw.content) return;

      const r = raw as Partial<AdminChatMessage> & SocketMsg;
      const message: AdminChatMessage = {
        id: r.id!,
        chatId,
        senderType: r.senderType ?? 'admin',
        senderName: typeof r.senderName === 'string' ? r.senderName : 'Support',
        content: r.content!,
        replyToMessageId: r.replyToMessageId,
        replyTo: r.replyTo,
        editedAt: r.editedAt,
        deliveredAt: r.deliveredAt ?? null,
        readAt: r.readAt ?? null,
        isRead: Boolean(r.isRead),
        createdAt:
          typeof raw.createdAt === 'string'
            ? raw.createdAt
            : new Date(raw.createdAt as Date).toISOString(),
        canEdit: r.canEdit,
      };

      queryClient.setQueryData<{ messages: AdminChatMessage[]; total: number; pages: number } | undefined>(
        messagesKey(chatId),
        (old) => {
          if (!old?.messages) return old;
          return { ...old, messages: mergeMessageList(old.messages, message) };
        }
      );

      queryClient.setQueryData<AdminChatSummary[] | undefined>(
        queryKeys.supportChats,
        (prev) => {
          if (!prev) return prev;
          const activeId = getActiveSupportChatId();
          const bump =
            isIncomingForPeer &&
            message.senderType === 'admin' &&
            activeId !== chatId;
          return prev.map((c) => {
            if (c.id !== chatId) return c;
            return {
              ...c,
              updatedAt: message.createdAt,
              lastMessage: {
                content: message.content,
                senderType: message.senderType,
                createdAt: message.createdAt,
              },
              unreadCount: activeId === chatId ? 0 : bump ? (c.unreadCount ?? 0) + 1 : c.unreadCount,
            };
          });
        }
      );

      void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
    };

    const unsub = subscribeSupportChatSocket({
      admin_chat_message: (payload) => applyMessage(payload, true),
      admin_chat_message_sent: (payload) => applyMessage(payload, false),
      admin_chat_message_edited: (payload) => {
        const p = payload as { chatId?: string; message?: unknown };
        applyMessage({ chatId: p.chatId, message: p.message }, false);
      },
      admin_chat_message_deleted: (payload) => {
        const p = payload as { chatId?: string; messageId?: string };
        if (typeof p.chatId !== 'string' || typeof p.messageId !== 'string') return;
        const mk = queryKeys.supportChatMessages(p.chatId, 1, 50);
        queryClient.setQueryData<{ messages: AdminChatMessage[]; total: number; pages: number } | undefined>(
          mk,
          (old) => {
            if (!old?.messages) return old;
            return {
              ...old,
              messages: old.messages.filter((m) => m.id !== p.messageId),
            };
          }
        );
      },
      admin_chat_closed: (payload) => {
        const p = payload as { chatId?: string; reason?: string };
        if (typeof p.chatId !== 'string') return;
        queryClient.setQueryData<AdminChatSummary[] | undefined>(queryKeys.supportChats, (prev) => {
          if (!prev) return prev;
          return prev.map((c) =>
            c.id === p.chatId
              ? { ...c, status: 'closed', closeReason: p.reason === 'inactivity' ? 'inactivity' : 'manual' }
              : c
          );
        });
      },
      admin_chat_reopened: (payload) => {
        const p = payload as { chatId?: string };
        if (typeof p.chatId !== 'string') return;
        queryClient.setQueryData<AdminChatSummary[] | undefined>(queryKeys.supportChats, (prev) => {
          if (!prev) return prev;
          return prev.map((c) =>
            c.id === p.chatId ? { ...c, status: 'active', closeReason: null } : c
          );
        });
      },
      admin_chat_purged: (payload) => {
        const p = payload as { chatId?: string };
        if (typeof p.chatId !== 'string') return;
        queryClient.setQueryData<AdminChatSummary[] | undefined>(queryKeys.supportChats, (prev) =>
          prev ? prev.filter((c) => c.id !== p.chatId) : prev
        );
        queryClient.removeQueries({ queryKey: messagesKey(p.chatId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
      },
      admin_chat_started: (payload) => {
        const p = payload as { chatId?: string };
        if (typeof p.chatId !== 'string') return;
        void queryClient.invalidateQueries({ queryKey: queryKeys.supportChats });
        void queryClient.invalidateQueries({ queryKey: queryKeys.supportUnreadCount });
      },
      admin_chat_typing: (payload) => {
        const p = payload as { chatId?: string; typing?: boolean; senderType?: string };
        const chatId = typeof p.chatId === 'string' ? p.chatId : '';
        if (!chatId || p.senderType !== 'admin') return;
        const prevTimer = typingClearTimers.current.get(chatId);
        if (prevTimer) clearTimeout(prevTimer);
        queryClient.setQueryData<{ typing: boolean } | undefined>(
          queryKeys.supportChatTyping(chatId),
          () => ({ typing: Boolean(p.typing) })
        );
        if (p.typing) {
          typingClearTimers.current.set(
            chatId,
            setTimeout(() => {
              queryClient.setQueryData(queryKeys.supportChatTyping(chatId), { typing: false });
              typingClearTimers.current.delete(chatId);
            }, 4000)
          );
        } else {
          typingClearTimers.current.delete(chatId);
        }
      },
      admin_chat_receipt: (payload) => {
        const p = payload as { chatId?: string; readAt?: string; deliveredAt?: string };
        const chatId = typeof p.chatId === 'string' ? p.chatId : '';
        if (!chatId || typeof p.readAt !== 'string') return;
        const mk = messagesKey(chatId);
        queryClient.setQueryData<{ messages: AdminChatMessage[]; total: number; pages: number } | undefined>(
          mk,
          (old) => {
            if (!old?.messages) return old;
            return {
              ...old,
              messages: old.messages.map((m) => {
                if (m.senderType !== 'user') return m;
                return {
                  ...m,
                  deliveredAt: p.deliveredAt != null ? p.deliveredAt : m.deliveredAt ?? null,
                  readAt: p.readAt,
                  isRead: true,
                };
              }),
            };
          }
        );
      },
    });

    return () => {
      unsub();
      disconnectSupportChatSocket();
    };
  }, [queryClient, user?.id]);

  return null;
}
