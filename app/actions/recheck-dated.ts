"use server";

/**
 * Answering a card Rahat worked out because the calendar closed a day a
 * meeting, a test or an exam week's "Marks due by" was arranged for
 * (docs/recheck.md, "Everything else dated"; lib/recheck/dated-cards.ts).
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
 *     its "Marks due by" cleared when that would fall before the new day;
 *   - Move, for an exam week: its "Marks due by" to the next school day,
 *     through set_exam_marks_due(), which only the examination in-charge,
 *     the principal or the admin may call, and which refuses a week written
 *     again since the card was worked out.
 * Each step is one events row naming the card (recheck.meeting_cancelled,
 * recheck.test_moved, recheck.exam_marks_moved, recheck.kept).
 */

import { revalidatePath } from "next/cache";
import { MARKS_COPY } from "@/app/[school]/marks/copy";
import { readDatedRecheckCards } from "@/app/[school]/recheck-reads";
import { schoolCalendars } from "@/app/[school]/calendar-reads";
import { todayInIndia } from "@/lib/attendance/register";
import { recordEvent } from "@/lib/events";
import { DATED_COPY } from "@/lib/recheck/copy";
import { isDatedFlow, isDatedKey, type DatedFlow } from "@/lib/recheck/dated";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import type { SetupResult } from "@/lib/school/setup-result";

const W = DATED_COPY;
const MARKS = MARKS_COPY.refusals;

/** What the ledger calls each flow's record. */
const ENTITY: Record<DatedFlow, string> = { meeting: "meeting", test: "assessment", exam: "calendar_day" };

export type DatedChoice = "step" | "keep";
/** The card as the page drew it: its flow, its meeting, test or exam week (as first saved), and its key (datedKey()). */
export type DatedCardRef = { flow: DatedFlow; ref: string; key: string };

export async function answerDatedRecheck(slug: string, card: DatedCardRef, choice: DatedChoice): Promise<SetupResult> {
  if (!card || !isDatedFlow(card.flow) || !isUuid(card.ref) || !isDatedKey(card.key, card.flow, card.ref) || (choice !== "step" && choice !== "keep")) {
    return { ok: false, error: W.changed };
  }
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? W.signIn : gate.refusal === "not_staff" ? W.notStaff : W.failed };
  const { actor } = gate;
  const key = card.key;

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
  const exam = card.flow === "exam" ? cards.exams.find((c) => c.key === key) : undefined;
  if (!meeting && !test && !exam) return { ok: false, error: W.changed };
  const rule = (meeting ?? test ?? exam)!.ruleId;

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
        entityType: ENTITY[card.flow],
        entityId: card.ref,
        action: "recheck.kept",
        payload: { rule },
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
        payload: { rule, days: cancelled },
      });
    }
    revalidatePath("/[school]", "layout");
    if (refused) return { ok: false, error: refused.hint ? W.changed : W.failed };
    return { ok: true };
  }

  if (exam) {
    // Move needs a school day close enough to propose; otherwise the admin's card opens the calendar instead.
    if (exam.moveTo === null) return { ok: false, error: W.changed };
    const { data: written, error } = await actor.supabase.rpc("set_exam_marks_due", { p_day: exam.dayId, p_marks_due: exam.moveTo });
    if (error) {
      // The week written again or taken off the calendar since (calendar_row_fixed: by another press at the same moment, which the row's guard refuses), or the person no longer one who sets it: the card no longer stands as drawn.
      if (["calendar_day_unknown", "calendar_row_fixed", "calendar_not_allowed", "calendar_marks_due"].includes(error.hint ?? "") || error.code === "42501") {
        revalidatePath("/[school]", "layout");
        return { ok: false, error: W.changed };
      }
      console.error("[recheck-dated] set_exam_marks_due failed:", error.code, error.message);
      return { ok: false, error: W.failed };
    }
    await recordEvent(actor.supabase, {
      schoolId: actor.schoolId,
      actorId: actor.staffId,
      entityType: ENTITY.exam,
      entityId: exam.examId,
      action: "recheck.exam_marks_moved",
      payload: { rule, day_id: written, from: exam.due, to: exam.moveTo },
    });
    revalidatePath("/[school]", "layout");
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
    payload: { rule, from: test.on, to: test.moveTo, marks_due_on: test.marksDueAfter },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
