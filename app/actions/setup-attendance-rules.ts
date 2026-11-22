"use server";

/**
 * School set-up › Attendance rules (docs/attendance-rules.md): the admin sets
 * or removes a Class's attendance rule for a school year, the board's or the
 * school's own.
 *
 * Every action re-checks who is asking (gateAdmin, which re-reads the user)
 * and writes through the admin's own Supabase session, so the database
 * decides again: save_attendance_rule() and remove_attendance_rule()
 * (migration 20261122100000) admit only the admin, refuse a board's rule
 * under 75% for Classes 10 and 12 and a school's own rule that is not
 * stricter than the board's, mark the rule replaced as removed, and write the
 * ledger's line themselves. The form's own check (lib/attendance-rules/
 * setup.ts) runs first, so a refusal usually comes back before a write. A
 * read that fails answers "couldn't reach", never "no longer there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { attendanceRulesCopy } from "@/app/[school]/admin/attendance/copy";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { checkRule, type CheckedRule, type RuleDraft } from "@/lib/attendance-rules/setup";
import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import type { SetupResult } from "@/lib/school/setup-result";
import { COULDNT_REACH } from "@/lib/supabase/access";

const E = attendanceRulesCopy().errors;

function failed(where: string, error: unknown): SetupResult {
  console.error(`[setup-attendance-rules] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

function done(): SetupResult {
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

function refusal(
  checked: Extract<CheckedRule, { ok: false }>,
  session: { startsOn: string; endsOn: string },
  otherPercent: number | null,
): SetupResult {
  const field = checked.field ?? undefined;
  const from = dayInWords(session.startsOn) ?? session.startsOn;
  const to = dayInWords(session.endsOn) ?? session.endsOn;
  switch (checked.reason) {
    case "kind":
      return { ok: false, error: E.kind };
    case "percent_missing":
      return { ok: false, error: E.percentMissing, field };
    case "percent_wrong":
      return { ok: false, error: E.percentWrong, field };
    case "until_wrong":
      return { ok: false, error: E.untilWrong, field };
    case "until_outside":
      return { ok: false, error: E.untilOutside(from, to), field };
    case "close_wrong":
      return { ok: false, error: E.closeWrong, field };
    case "source_too_long":
      return { ok: false, error: E.sourceTooLong, field };
    case "board_floor":
      return { ok: false, error: E.boardFloor, field };
    case "not_stricter":
      return { ok: false, error: E.notStricter(otherPercent ?? 0), field };
    case "school_lower":
      return { ok: false, error: E.schoolLower(otherPercent ?? 0), field };
  }
}

export type SaveAttendanceRuleInput = {
  sessionId: string;
  classLevelId: string;
  setBy: "board" | "school";
  draft: RuleDraft;
};

/** Sets a Class's rule of one kind for a school year, replacing the one before. */
export async function saveAttendanceRule(slug: string, input: SaveAttendanceRuleInput): Promise<SetupResult> {
  if (!input || !isUuid(input.sessionId) || !isUuid(input.classLevelId)) return { ok: false, error: E.classGone };
  if (input.setBy !== "board" && input.setBy !== "school") return { ok: false, error: E.kind };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const [sessionRes, classRes, otherRes] = await Promise.all([
    actor.supabase
      .from("academic_sessions")
      .select("starts_on, ends_on")
      .eq("school_id", actor.schoolId)
      .eq("id", input.sessionId)
      .maybeSingle(),
    actor.supabase
      .from("class_levels")
      .select("standard_level")
      .eq("school_id", actor.schoolId)
      .eq("id", input.classLevelId)
      .maybeSingle(),
    actor.supabase
      .from("attendance_rules")
      .select("min_percent")
      .eq("school_id", actor.schoolId)
      .eq("session_id", input.sessionId)
      .eq("class_level_id", input.classLevelId)
      .eq("set_by", input.setBy === "board" ? "school" : "board")
      .is("removed_at", null)
      .maybeSingle(),
  ]);
  if (sessionRes.error || classRes.error || otherRes.error) return { ok: false, error: COULDNT_REACH };
  if (!sessionRes.data || !classRes.data) return { ok: false, error: E.classGone };
  const session = { startsOn: sessionRes.data.starts_on, endsOn: sessionRes.data.ends_on };
  const otherPercent = otherRes.data?.min_percent ?? null;

  const checked = checkRule(input.setBy, input.draft, {
    session,
    standardLevel: classRes.data.standard_level,
    otherPercent,
  });
  if (!checked.ok) return refusal(checked, session, otherPercent);
  const { rule } = checked;

  const res = await actor.supabase.rpc("save_attendance_rule", {
    p_session: input.sessionId,
    p_class_level: input.classLevelId,
    p_set_by: rule.setBy,
    p_min_percent: rule.minPercent,
    p_counted_until: rule.countedUntil,
    p_close_days: rule.closeDays,
    p_source: rule.source,
  });
  if (res.error) {
    switch (res.error.hint) {
      case "attendance_rule_not_allowed":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      case "attendance_rule_class":
        return { ok: false, error: E.classGone };
      case "attendance_rule_kind":
        return { ok: false, error: E.kind };
      case "attendance_rule_percent":
        return { ok: false, error: E.percentWrong, field: "value" };
      case "attendance_rule_until":
        return refusal({ ok: false, reason: "until_outside", field: "endsOn" }, session, otherPercent);
      case "attendance_rule_close":
        return { ok: false, error: E.closeWrong, field: "capacity" };
      case "attendance_rule_source":
        return { ok: false, error: E.sourceTooLong, field: "description" };
      case "attendance_rule_board_floor":
        return { ok: false, error: E.boardFloor, field: "value" };
      // Someone saved the other kind of rule since this page read it: the
      // page's figure is stale, so ask for a fresh look rather than quote it.
      case "attendance_rule_not_stricter":
      case "attendance_rule_school_lower":
        return { ok: false, error: E.gone };
      default:
        // Two saves of the same rule at once meet at the one live rule of a
        // kind (attendance_rules_one_uq).
        if (res.error.code === "23505") return { ok: false, error: E.gone };
        return failed("save_attendance_rule", res.error);
    }
  }
  return done();
}

/** Takes a rule away: it is marked removed and kept, with every warning sent under it. */
export async function removeAttendanceRule(slug: string, ruleId: string): Promise<SetupResult> {
  if (!isUuid(ruleId)) return { ok: false, error: E.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const res = await actor.supabase.rpc("remove_attendance_rule", { p_rule: ruleId });
  if (res.error) {
    // Gone already, or removed by another tab a moment ago.
    if (res.error.hint === "attendance_rule_unknown" || res.error.hint === "attendance_rule_row_fixed") {
      return { ok: false, error: E.gone };
    }
    return failed("remove_attendance_rule", res.error);
  }
  return done();
}
