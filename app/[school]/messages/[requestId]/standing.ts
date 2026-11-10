/**
 * The author's own standing answers on one conversation (R13,
 * lib/requests/standing.ts): their typed answers Rahat keeps for other
 * parents who ask the same, with whom they are kept for and how often they
 * were given again. Row-level security shows each author their own rows
 * only (request_standing_answers_author_read), so the other side and every
 * colleague read none. A failed read throws, as every page read does.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { STANDING_WORDS, type MyStandingAnswer } from "@/lib/requests/standing";
import { readData } from "@/lib/supabase/read-guard";
import { readGroupLabel, readSectionLabel } from "../names";

export type ShownStandingAnswer = { kept: MyStandingAnswer; parents: string };

/** The person's kept answers on the conversation, by the message they came from. */
export async function readMyStandingAnswers(actor: StaffActor, requestId: string): Promise<Map<string, ShownStandingAnswer>> {
  const rows =
    readData(
      await actor.supabase
        .from("request_standing_answers")
        .select("message_id, until_at, reuse_count, not_what_asked_count, audience, section_id, teaching_group_id")
        .eq("school_id", actor.schoolId)
        .eq("request_id", requestId),
    ) ?? [];
  const shown = new Map<string, ShownStandingAnswer>();
  for (const r of rows) {
    const label =
      r.audience === "section" && r.section_id
        ? await readSectionLabel(actor, r.section_id)
        : r.audience === "group" && r.teaching_group_id
          ? await readGroupLabel(actor, r.teaching_group_id)
          : null;
    shown.set(r.message_id, {
      kept: { messageId: r.message_id, untilAt: r.until_at, reuseCount: r.reuse_count, notWhatAskedCount: r.not_what_asked_count },
      parents: label ? STANDING_WORDS.parentsOf(label) : STANDING_WORDS.otherParents,
    });
  }
  return shown;
}
