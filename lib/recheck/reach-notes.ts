/**
 * C4 of the re-check (docs/recheck.md, "A Section or a child changes"): a
 * meeting or class whose invited teaching group has closed. Whom a meeting
 * invites is read each day (audience_children(), migration 20261029180000),
 * so a child who moves Section or leaves is invited by their new groups and
 * no longer by the old ones without anyone doing anything. A group that
 * closes, though, leaves a class held for nobody from it, and its organiser
 * was not told: an Olympiad batch ends on 30 November, and the Saturday
 * class that invites it goes on into December.
 *
 *   - meetingReachNotes: the person's own meetings, not cancelled, with a
 *     day still to come after a teaching group they invite closed. One note
 *     for each meeting and group, in "For your information", from the time
 *     the group was last saved (when it was closed, as far as the record
 *     says). A meeting the organiser saved again after that keeps the group
 *     knowingly, so it gets no note. Nothing is asked: the organiser opens
 *     the class to invite others or cancel it.
 *
 * Pure: no Supabase, no React.
 */

import { dayCancelled, lastDay, meetingDays, type MeetingSeries } from "@/lib/my-calendar/meetings";

/** A teaching group that has closed, as app/[school]/recheck-reads.ts reads it. */
export type ClosedGroup = {
  id: string;
  /** Its own name, for a group the admin made ("Maths Olympiad"); null for a whole Section's subject group. */
  name: string | null;
  /** Its last day. */
  closedOn: string;
  /** When it was last saved: the closing, unless it was changed again since. */
  savedAt: string;
};

export type ReachNote = {
  /** recheck:reach:<meeting>:<group>: clearing it holds for that meeting and group. */
  key: string;
  meetingId: string;
  title: string;
  /** The group's own name, else the invitation's words without "Parents of" ("Maths, 9-A"). */
  group: string;
  closedOn: string;
  /** The meeting's first day still to come after the group closed. */
  next: string;
  arrivedAt: string;
};

export function meetingReachNotes(meetings: readonly MeetingSeries[], closed: ReadonlyMap<string, ClosedGroup>, today: string): ReachNote[] {
  const notes: ReachNote[] = [];
  for (const m of meetings) {
    if (!m.mine || m.cancelledAt !== null || !m.invited) continue;
    const days = meetingDays(m, today, lastDay(m)).filter((d) => dayCancelled(m, d) === null);
    if (days.length === 0) continue;
    const seen = new Set<string>();
    for (const invite of m.invited) {
      if (invite.audience !== "group") continue;
      for (const id of invite.targets) {
        const g = closed.get(id);
        if (!g || seen.has(id)) continue;
        // Saved again after the group closed: kept knowingly.
        if (m.changedAt !== null && Date.parse(m.changedAt) > Date.parse(g.savedAt)) continue;
        const next = days.find((d) => d > g.closedOn);
        if (!next) continue;
        seen.add(id);
        notes.push({
          key: `recheck:reach:${m.id}:${id}`,
          meetingId: m.id,
          title: m.title,
          group: g.name ?? invite.label.replace(/^Parents of /, ""),
          closedOn: g.closedOn,
          next,
          arrivedAt: g.savedAt,
        });
      }
    }
  }
  return notes;
}
