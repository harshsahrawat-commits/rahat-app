/**
 * "Reply to <sender>" on a notice to staff (requests, R10;
 * docs/communication.md, decision 19, the owner's answer 3a of 9
 * November 2026): an instruction stays a notice, and whoever it reached may
 * answer its sender privately. The reply is a conversation of Rahat's
 * Messages (migration 20261110150000), which only its two sides read, so
 * nobody else the notice reached sees it, and the sender's notice page keeps
 * its counts.
 *
 * The notice's page links to New message with ?notice=<id>; that page offers
 * only the notice's sender, while they are on Rahat and on the staff, with
 * the title "Re: <the notice's title>" to begin with.
 *
 * Pure: no Supabase, no React.
 */

import { REQUEST_LIMITS } from "./compose";

export const NOTICE_REPLY_WORDS = {
  /** On the notice's page. */
  notice: {
    reply: "Reply",
    /** Said aloud only: the visible word is short because the hint beside it names the sender. */
    replyAria: (sender: string) => `Reply to ${sender}`,
    hint: (sender: string) => `Only ${sender} reads your reply. Nobody else this notice reached sees it.`,
  },
  /** On New message. */
  compose: {
    back: "Back to the notice",
    heading: (sender: string) => `Reply to ${sender}`,
    intro: (title: string, sender: string) =>
      `About the notice "${title}". Only ${sender} reads your reply, and it stays in your Messages, where you'll see their answer.`,
    toLegend: "To",
    toHint: "The person who sent the notice.",
    gone: (sender: string) => `${sender} isn't on Rahat any more, so a reply can't reach them.`,
    other: "Write a new message instead",
  },
} as const;

/** New message, replying to a notice's sender. */
export function noticeReplyHref(school: string, noticeId: string): string {
  return `/${school}/messages/new?notice=${encodeURIComponent(noticeId)}`;
}

/** The reply's title to begin with: "Re: " and the notice's title, within a request title's length. */
export function replyTitle(noticeTitle: string): string {
  const title = `Re: ${noticeTitle.trim()}`;
  return title.length <= REQUEST_LIMITS.title ? title : `${title.slice(0, REQUEST_LIMITS.title - 1).trimEnd()}…`;
}

/** A notice as it reached the person (staff_notices()): enough to say whether it offers "Reply to". */
export type Repliable = {
  for_me: boolean;
  sent_by_me: boolean;
  withdrawn_at: string | null;
  sender_staff_id: string | null;
};

/** Whether the notice's page offers "Reply to <sender>": it reached them, still stands, and another member of staff sent it. */
export function offersReply(row: Repliable): boolean {
  return row.for_me && !row.sent_by_me && row.withdrawn_at === null && row.sender_staff_id !== null;
}
