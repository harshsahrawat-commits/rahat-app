/**
 * How the Your chats page sorts and names a person's chats with Rahat (the
 * Rahat bar, pull request 7; the owner's answer 8, 4 November 2026: laid
 * out like Claude's). The list falls under Today, Yesterday, Previous 7 days
 * and Earlier, by the day of each chat's last message in India; a chat is
 * kept 30 days after it, so Earlier ends there. Over the conversation, the
 * day and time it started.
 *
 * Shared by the browser and its tests, so it imports nothing but the chat's
 * own shape.
 */

import type { ChatRow } from "./chat-turns";

export type ChatGroup = { label: string; chats: ChatRow[] };

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });

/** The day in India, as YYYY-MM-DD. */
function dayOf(at: Date): string {
  return DAY.format(at);
}

/** Whole days from one India day to another. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const GROUP_WORDS = { today: "Today", yesterday: "Yesterday", week: "Previous 7 days", earlier: "Earlier" } as const;

/** The chats under their day's heading, newest first, leaving out a heading with none. */
export function chatGroups(chats: readonly ChatRow[], now: Date = new Date()): ChatGroup[] {
  const today = dayOf(now);
  const groups: ChatGroup[] = [
    { label: GROUP_WORDS.today, chats: [] },
    { label: GROUP_WORDS.yesterday, chats: [] },
    { label: GROUP_WORDS.week, chats: [] },
    { label: GROUP_WORDS.earlier, chats: [] },
  ];
  const newest = [...chats].sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  for (const chat of newest) {
    const at = new Date(chat.lastMessageAt);
    if (Number.isNaN(at.getTime())) continue;
    const ago = daysBetween(dayOf(at), today);
    groups[ago <= 0 ? 0 : ago === 1 ? 1 : ago <= 7 ? 2 : 3]!.chats.push(chat);
  }
  return groups.filter((g) => g.chats.length > 0);
}

/** "Started today at 8:12 am", "Started yesterday at 4:15 pm", "Started on Monday, 2 November at 9:05 am", in India's time. */
export function startedWords(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const time = TIME.format(at).toLowerCase();
  const ago = daysBetween(dayOf(at), dayOf(now));
  if (ago <= 0) return `Started today at ${time}`;
  if (ago === 1) return `Started yesterday at ${time}`;
  return `Started on ${DAY_MONTH.format(at).replace(/^(\w+) /, "$1, ")} at ${time}`;
}
