/**
 * The server's half of the calendar's cards (./meetings.ts holds the pure
 * half): adding exactly the approved meeting or class, and cancelling one
 * day of one or all of it, by the calendar's own actions (addMeeting and
 * cancelMeeting, app/actions/meetings.ts), under the person's own sign-in in
 * the school of the address, so the database decides exactly as for the New
 * meeting or class page and the meeting's card: who may be invited, that only
 * the organiser cancels, that nothing over or cancelled changes.
 *
 * The card's id is the meeting's request key, and add_meeting() records the
 * card it came from, so a second Approve, or a retry after a dropped answer,
 * answers the meeting the first one added and never adds it twice.
 * Cancelling again changes nothing.
 *
 * Neither can be undone: everyone invited sees a meeting, or its
 * cancelling, at once (the card says so before the tap). Undo answers that
 * it can't, and says where to cancel instead.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { addMeeting, cancelMeeting } from "@/app/actions/meetings";
import type { ChangeRuntime } from "./carry-out";
import { ADD_MEETING_TOOL, AddMeeting, CANCEL_MEETING_TOOL, CancelMeeting, meetingSummary, weekdaysFrom } from "./meetings";

export type MeetingActions = { add: typeof addMeeting; cancel: typeof cancelMeeting };

const REAL: MeetingActions = { add: addMeeting, cancel: cancelMeeting };

export const MEETING_RUN_WORDS = {
  addRefused: (why: string) => `Rahat couldn't add it to your calendar: ${why}`,
  cancelRefused: (why: string) => `Rahat couldn't cancel it: ${why}`,
  addNoUndo: "Everyone invited already sees it, so it can't be taken back. To call it off, cancel it on your calendar, or ask Rahat to cancel it.",
  cancelNoUndo: "Everyone invited was told it is cancelled, and a cancelled day can't be put back. You can set it up again.",
  notValid: "The meeting's name, times or who it invites were not right.",
} as const;

export function addMeetingRuntime(actions: MeetingActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = AddMeeting.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: MEETING_RUN_WORDS.notValid };
      const m = parsed.data;
      const weekdays = weekdaysFrom(m.days);
      const added = await actions.add(
        ctx.slug,
        ctx.cardId,
        {
          title: m.title,
          startsOn: m.startsOn,
          startsAt: m.at,
          minutes: String(m.minutes),
          often: weekdays.length > 0 ? "weekly" : "once",
          weekdays,
          untilOn: m.untilOn ?? "",
          link: m.link ?? "",
          place: m.place ?? "",
          note: m.note,
          invites: m.invites.map((i) => ({ audience: i.audience, targets: i.targets })),
        },
        ctx.cardId,
      );
      if (!added.ok) return { ok: false, reason: "refused", words: MEETING_RUN_WORDS.addRefused(added.error) };
      return {
        ok: true,
        summary: meetingSummary.added(m),
        before: null,
        after: { meetingId: added.id, title: m.title, startsOn: added.startsOn, invited: m.invites.map((i) => i.label) },
        undoWith: { meetingId: added.id },
      };
    },

    async undo() {
      return { ok: false, words: MEETING_RUN_WORDS.addNoUndo };
    },
  };
}

export function cancelMeetingRuntime(actions: MeetingActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = CancelMeeting.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: MEETING_RUN_WORDS.notValid };
      const c = parsed.data;
      const done = await actions.cancel(ctx.slug, c.meetingId, c.on);
      if (!done.ok) return { ok: false, reason: "refused", words: MEETING_RUN_WORDS.cancelRefused(done.error) };
      return {
        ok: true,
        summary: meetingSummary.cancelled(c),
        before: { meetingId: c.meetingId, cancelled: false },
        after: { meetingId: c.meetingId, title: c.title, on: c.on, cancelled: true },
        undoWith: { meetingId: c.meetingId },
      };
    },

    async undo() {
      return { ok: false, words: MEETING_RUN_WORDS.cancelNoUndo };
    },
  };
}

/** The calendar's cards' server halves, by the name each card keeps. */
export function meetingRuntimes(): Record<string, ChangeRuntime> {
  return { [ADD_MEETING_TOOL]: addMeetingRuntime(), [CANCEL_MEETING_TOOL]: cancelMeetingRuntime() };
}
