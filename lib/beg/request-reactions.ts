/** Emoji reactions shared by request cards and the request detail screen. */
export const REQUEST_REACTION_EMOJIS = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '👍', label: 'Like' },
  { emoji: '🙏', label: 'Praying' },
  { emoji: '🥺', label: 'Touched' },
  { emoji: '🤗', label: 'Hug' },
] as const;

export type RequestReactionChoice = {
  emoji: string;
  label: string;
};

/**
 * Picker options for a request. The five support emojis are always offered.
 * A reaction saved before that set (😂, 😢, or 🎉) stays visible only for the person
 * who already used it, so they can tap it again to remove it.
 */
export function requestReactionChoices(
  currentEmoji: string | null | undefined
): readonly RequestReactionChoice[] {
  if (
    !currentEmoji ||
    REQUEST_REACTION_EMOJIS.some((item) => item.emoji === currentEmoji)
  ) {
    return REQUEST_REACTION_EMOJIS;
  }
  return [...REQUEST_REACTION_EMOJIS, { emoji: currentEmoji, label: 'Current reaction' }];
}
