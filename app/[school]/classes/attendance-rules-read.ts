/**
 * The school's attendance rules this school year, read for the principal and
 * the admin: the list behind the home page's "Attendance rules" tile, and the
 * tile's counts (docs/attendance-rules.md, "What the principal and the admin
 * see"; lib/attendance-rules/school.ts counts them).
 *
 * Only the Sections whose register the person reads are counted: the admin
 * reads every one, and a principal in charge of some Classes only theirs, as
 * the register's own rule decides (attendance_read; sections_in_scope();
 * registersRead(), which a Section's "Attendance this term" asks too). So
 * a child is never shown with no days because their days could not be read
 * (the reviewer's note on #975): each rule is counted once by
 * attendance_rule_counts(), run as the person, and only the rows of those
 * Sections are kept. A rule in a Class none of whose Sections the person
 * reads is still listed, with no child under it. Reads that could pass the
 * API's thousand rows are read in pieces and pages (forChildren). A warning
 * kept under an earlier save of a rule counts for the rule in force, as on
 * Your Class. A failed read throws (readData; #75).
 *
 * Server-only.
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { schoolDayIn } from "@/lib/calendar/days";
import { forChildren } from "@/lib/documents/section-cards";
import { sitsBoardExam } from "@/lib/attendance-rules/setup";
import { placeKey, schoolRules, type RulesTile, type SchoolCountRow, type SchoolRules } from "@/lib/attendance-rules/school";
import { isAdminRole } from "@/lib/roles";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isThePrincipal } from "../cover/month-read";

/**
 * The Sections whose register the person reads, as attendance_read decides: "all" for the admin, otherwise
 * those in their reach to see or to take the register. A day's substitution in a register is left out: it
 * opens one day's register, not the school year a rule counts over. Places are read school-wide and the
 * register is not, so a rule counted in a Section outside these would show every child with no days.
 */
export async function registersRead(actor: StaffActor): Promise<"all" | ReadonlySet<string>> {
  const { supabase, schoolId } = actor;
  const [admin, sees, marks] = await Promise.all([
    isAdminRole(actor.role) ? Promise.resolve(true) : supabase.rpc("schools_i_admin").then((r) => (readData(r) ?? []).includes(schoolId)),
    supabase.rpc("sections_in_scope", { p_code: "attendance.see" }),
    supabase.rpc("sections_in_scope", { p_code: "attendance.mark" }),
  ]);
  if (admin) return "all";
  return new Set([...(readData(sees) ?? []), ...(readData(marks) ?? [])]);
}

/** The school's rules this year with every counted child's standing; null when the school has no current school year. */
export async function readSchoolRules(actor: StaffActor, today: string, calendars: readonly DatedCalendar[]): Promise<SchoolRules | null> {
  const { supabase, schoolId } = actor;
  const school = readData(await supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle());
  const sessionId = school?.current_session_id ?? null;
  if (!sessionId) return null;
  const session = readData(await supabase.from("academic_sessions").select("starts_on, ends_on").eq("school_id", schoolId).eq("id", sessionId).maybeSingle());
  if (!session) return null;
  const empty: SchoolRules = { classes: [], counts: { below: 0, close: 0, early: 0, met: 0 } };

  // Every row of the year's rules, the replaced and removed ones too: every save is a new row
  // (save_attendance_rule()), so a warning kept under an earlier row of the same kind, for the same Class,
  // counts for that kind's rule in force. The rules in force are the ones not removed.
  const allRows =
    readData(
      await supabase
        .from("attendance_rules")
        .select("id, class_level_id, set_by, min_percent, counted_until, close_days, source, removed_at")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId),
    ) ?? [];
  const rules = allRows.filter((r) => r.removed_at === null);
  if (rules.length === 0) return empty;
  const kindOf = (r: { class_level_id: string; set_by: string }) => `${r.class_level_id}:${r.set_by}`;
  const inForce = new Map(rules.map((r) => [kindOf(r), r.id] as const));
  const ruleNow = new Map(allRows.flatMap((r) => (inForce.has(kindOf(r)) ? [[r.id, inForce.get(kindOf(r))!] as const] : [])));
  const classIds = [...new Set(rules.map((r) => r.class_level_id))];

  const [levelsRead, sectionsRead, reads] = await Promise.all([
    supabase.from("class_levels").select("id, name, sort_order, standard_level").eq("school_id", schoolId).in("id", classIds),
    supabase
      .from("sections")
      .select("id, name, class_level_id, class_levels(name, short_name)")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .in("class_level_id", classIds),
    registersRead(actor),
  ]);
  const sections = (readData(sectionsRead) ?? [])
    .filter((s) => reads === "all" || reads.has(s.id))
    .map((s) => ({
      id: s.id,
      classLevelId: s.class_level_id,
      label: s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : (s.name ?? ""),
    }));
  const readable = new Set(sections.map((s) => s.id));

  // Each rule once, every child placed in its Class with the one Section counted for them (a child who moved on
  // the rule's day is counted in the newer one), kept only in the Sections the person reads.
  const counted = await Promise.all(
    rules.map(async (rule): Promise<[string, SchoolCountRow[]]> => {
      if (!sections.some((s) => s.classLevelId === rule.class_level_id)) return [rule.id, []];
      const rows = await forChildren([rule.id], (_, from, to) => supabase.rpc("attendance_rule_counts", { p_rule: rule.id }).order("student_id").range(from, to));
      return [rule.id, rows.filter((c) => readable.has(c.section_id))];
    }),
  );
  const counts = new Map<string, SchoolCountRow[]>(counted);
  const ids = [...new Set([...counts.values()].flat().map((c) => c.student_id))];

  const [names, markedToday, placedToday, leaves, warnings] = await Promise.all([
    forChildren(ids, (piece, from, to) => supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", piece).order("id").range(from, to)),
    forChildren(
      sections.map((s) => s.id),
      (piece, from, to) =>
        supabase.from("attendance").select("id, student_id").eq("school_id", schoolId).eq("day", today).in("section_id", piece).order("id").range(from, to),
    ),
    // Who is placed in each Section today: once a rule's day has passed, a child counted in a Section may have left it.
    forChildren(
      sections.map((s) => s.id),
      (piece, from, to) =>
        supabase
          .from("enrollments")
          .select("id, student_id, section_id")
          .eq("school_id", schoolId)
          .in("section_id", piece)
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`)
          .order("id")
          .range(from, to),
    ),
    forChildren(ids, (piece, from, to) =>
      supabase
        .from("student_leaves")
        .select("id, student_id, starts_on, ends_on, withdrawn_at")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .gte("ends_on", today)
        .is("withdrawn_at", null)
        .order("id")
        .range(from, to),
    ),
    forChildren(
      [...ruleNow.keys()],
      (piece, from, to) =>
        supabase.from("attendance_warnings").select("id, rule_id, student_id, band, sent_at").eq("school_id", schoolId).in("rule_id", piece).order("id").range(from, to),
    ),
  ]);

  return schoolRules({
    sessionStarts: session.starts_on,
    sessionEnds: session.ends_on,
    classes: (readData(levelsRead) ?? []).map((l) => ({ id: l.id, name: l.name, sortOrder: l.sort_order, boardExam: sitsBoardExam(l.standard_level) })),
    sections,
    rules,
    counts,
    names: new Map(names.map((n) => [n.id, n.full_name] as const)),
    open: (classLevelId, day) => schoolDayIn(calendars, day, classLevelId).open,
    markedToday: new Set(markedToday.map((m) => m.student_id)),
    placedToday: new Set(placedToday.map((p) => placeKey(p.student_id, p.section_id))),
    leaves,
    warnings: warnings.flatMap((w) => {
      const now = ruleNow.get(w.rule_id);
      return now ? [{ ...w, rule_id: now }] : [];
    }),
    today,
  });
}

/**
 * The home page's "Attendance rules" tile for the principal of the whole
 * school and the admin; null for everyone else, and while no Class has a
 * rule this year. A count that fails is said on the tile, and the home page
 * still opens.
 */
export async function readRulesTile(actor: StaffActor, today: string, calendars: () => Promise<readonly DatedCalendar[]>): Promise<RulesTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!isAdminRole(actor.role) && !(await isThePrincipal(actor))) return null;
    const rules = await readSchoolRules(actor, today, await calendars());
    if (!rules || rules.classes.length === 0) return null;
    return { counts: rules.counts, classes: rules.classes.map((k) => ({ name: k.className, counts: k.counts })) };
  } catch (error) {
    console.error("[attendance rules tile] couldn't count the children under the rules:", error);
    return { failed: true };
  }
}
