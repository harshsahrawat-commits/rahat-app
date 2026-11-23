"use server";

/**
 * Answering a card Rahat worked out because the calendar closed a day a
 * meeting or a test was arranged for (docs/recheck.md, "Everything else
 * dated"; lib/recheck/dated-cards.ts).
 *
 * The action re-reads who is asking (staffForAction, which asks Supabase
 * Auth again) and works the card out again from the person's own reads
 * (app/[school]/recheck-reads.ts), so it acts only while the card still
 * stands: a closure taken back, a meeting changed or a test moved since the
 * page was drawn is refused in words, and nothing changes. Then, under the
 * person's own sign-in, so the database decides as for the screens' own
 * buttons:
 *   - Keep: the card's key in cleared_items (each person's own rows,
 *     migration 20261027120000), so it is not raised again for that
 *     closure;
 *   - Cancel, for a meeting: each day the closure closes, through
 *     cancel_meeting_day(), which only the organiser may call and which
 *     tells everyone invited;
 *   - Move, for a test: its date to the next school day of its group, as
 *     changeTest (./marks.ts) writes it, while it is not published, with
 *     its "Marks due by" cleared when that would fall before the new day.
 * Each step is one events row naming the card (recheck.meeting_cancelled,
 * recheck.test_moved, recheck.kept).
 */

import { revalidatePath } from "next/cache";
import { MARKS_COPY } from "@/app/[school]/marks/copy";
import { readDatedRecheckCards } from "@/app/[school]/recheck-reads";
import { schoolCalendars } from "@/app/[school]/calendar-reads";
import { todayInIndia } from "@/lib/attendance/register";
import { recordEvent } from "@/lib/events";
import { DATED_COPY } from "@/lib/recheck/copy";
import { datedKey, isDatedFlow, type DatedFlow } from "@/lib/recheck/dated";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import type { SetupResult } from "@/lib/school/setup-result";

const W = DATED_COPY;
const MARKS = MARKS_COPY.refusals;

export type DatedChoice = "step" | "keep";
export type DatedCardRef = { flow: DatedFlow; ref: string; rule: string };

/** A rule is a calendar day's id, or "week:" and a week's id. */
function validRule(rule: unknown): rule is string {
  if (typeof rule !== "string") return false;
  const id = rule.startsWith("week:") ? rule.slice(5) : rule;
  return isUuid(id);
}

export async function answerDatedRecheck(slug: string, card: DatedCardRef, choice: DatedChoice): Promise<SetupResult> {
  if (!card || !isDatedFlow(card.flow) || !isUuid(card.ref) || !validRule(card.rule) || (choice !== "step" && choice !== "keep")) {
    return { ok: false, error: W.changed };
  }
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? W.signIn : gate.refusal === "not_staff" ? W.notStaff : W.failed };
  const { actor } = gate;
  const key = datedKey(card.flow, card.ref, card.rule);

  let cards;
  try {
    const today = todayInIndia();
    cards = await readDatedRecheckCards(actor, today, await schoolCalendars(actor.schoolId), new Date());
  } catch (error) {
    console.error("[recheck-dated] couldn't work the card out again:", error);
    return { ok: false, error: W.failed };
  }
  const meeting = card.flow === "meeting" ? cards.meetings.find((c) => c.key === key) : undefined;
  const test = card.flow === "test" ? cards.tests.find((c) => c.key === key) : undefined;
  if (!meeting && !test) return { ok: false, error: W.changed };

  if (choice === "keep") {
    // The person is the row's owner by default (user_id = auth.uid()); 23505: kept already, perhaps in another tab.
    const { error } = await actor.supabase.from("cleared_items").insert({ school_id: actor.schoolId, item_key: key });
    if (error && error.code !== "23505") {
      console.error("[recheck-dated] keep failed:", error.code, error.message);
      return { ok: false, error: W.failed };
    }
    if (!error) {
      await recordEvent(actor.supabase, {
        schoolId: actor.schoolId,
        actorId: actor.staffId,
        entityType: card.flow === "meeting" ? "meeting" : "assessment",
        entityId: card.ref,
        action: "recheck.kept",
        payload: { rule: card.rule },
      });
    }
    revalidatePath("/[school]", "layout");
    return { ok: true };
  }

  if (meeting) {
    const cancelled: string[] = [];
    let refused: { hint: string } | null = null;
    for (const day of meeting.days) {
      const { error } = await actor.supabase.rpc("cancel_meeting_day", { p_meeting_id: meeting.meetingId, p_on: day });
      if (error) {
        if (!error.hint) console.error("[recheck-dated] cancel_meeting_day failed:", error.code, error.message);
        refused = { hint: error.hint ?? "" };
        break;
      }
      cancelled.push(day);
    }
    // Days cancelled before a refusal stay cancelled, so the ledger names them too; the page redraws with what is left.
    if (cancelled.length > 0) {
      await recordEvent(actor.supabase, {
        schoolId: actor.schoolId,
        actorId: actor.staffId,
        entityType: "meeting",
        entityId: meeting.meetingId,
        action: "recheck.meeting_cancelled",
        payload: { rule: card.rule, days: cancelled },
      });
    }
    revalidatePath("/[school]", "layout");
    if (refused) return { ok: false, error: refused.hint ? W.changed : W.failed };
    return { ok: true };
  }

  // A test: Move needs a school day close enough to propose; otherwise the card opens the test instead.
  if (!test || test.moveTo === null) return { ok: false, error: W.changed };
  const { data, error } = await actor.supabase
    .from("assessments")
    .update({ conducted_on: test.moveTo, marks_due_on: test.marksDueAfter })
    .eq("school_id", actor.schoolId)
    .eq("id", test.testId)
    .eq("conducted_on", test.on)
    .is("published_at", null)
    .select("id");
  if (error) {
    // The test's own rules, in the marks pages' words: the new day outside the session, a mark that would be stranded, the test published meanwhile.
    if (error.hint === "test_outside_session") return { ok: false, error: MARKS.outsideSession };
    if (error.hint === "test_date_strands_marks") return { ok: false, error: MARKS.dateStrandsMarks };
    if (error.hint === "test_published") return { ok: false, error: MARKS.published };
    if (error.code === "42501") return { ok: false, error: W.changed };
    console.error("[recheck-dated] moving the test failed:", error.code, error.message);
    return { ok: false, error: W.failed };
  }
  if (!data || data.length === 0) return { ok: false, error: W.changed };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "assessment",
    entityId: test.testId,
    action: "recheck.test_moved",
    payload: { rule: card.rule, from: test.on, to: test.moveTo, marks_due_on: test.marksDueAfter },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
