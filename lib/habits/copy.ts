/**
 * Habits' words on the screens (capability 4, docs/habits-plan.md): the same
 * on every page that shows a Recent list or marks the card opened last. Plain
 * words, English only, and never a word about how Rahat knows: for a plain
 * Recent block the heading "Recent" is explanation enough (the plan).
 */

export const RECENT_COPY = {
  heading: "Recent",
  remove: "Remove",
  /** The Remove button's name for a screen reader. */
  removeLabel: (name: string) => `Remove ${name} from Recent`,
  /** The tag on the one card of a picker the person opened last. */
  lastOpened: "Last opened",
} as const;
