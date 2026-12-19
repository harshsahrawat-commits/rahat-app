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
 * kept under an earlier save of a rule is filed under the rule in force, as on
 * Your Class: it counts while the rule is unchanged, and is kept apart as given
 * before the change once the rule changed (warningsBelongTo; audit F-050). A
 * failed read throws (readData; #75).
 *
 * Also a Board rule's shortage list once its day has passed, with the leaves
 * and warnings behind it (lib/attendance-rules/shortage.ts).
 *
 * Server-only.
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { schoolDayIn } from "@/lib/calendar/days";
import { forChildren } from "@/lib/documents/section-cards";
import { ruleOf, warningsBelongTo } from "@/lib/attendance-rules/section";
import { sitsBoardExam } from "@/lib/attendance-rules/setup";
import { shortageList, type ShortageList } from "@/lib/attendance-rules/shortage";
import { placeKey, schoolRules, type RulesTile, type SchoolCountRow, type SchoolRules, type SchoolSection } from "@/lib/attendance-rules/school";
import { isAdminRole } from "@/lib/roles";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isThePrincipal } from "../cover/month-read";

/** Who reads the rules: the person's own sign-in, the school, and their role (the admin reads every Section). The Rahat bar passes these too. */
export type RulesReader = Pick<StaffActor, "supabase" | "schoolId" | "role">;

/**
 * The Sections whose register the person reads, as attendance_read decides: "all" for the admin, otherwise
 * those in the reach of either attendance tick and those whose register they keep (registers_i_keep(): the
 * Class teacher's, audit F-046). A register open to them for one day only is left out: it
 * opens one day's register, not the school year a rule counts over. Places are read school-wide and the
 * register is not, so a rule counted in a Section outside these would show every child with no days.
 */
export async function registersRead(actor: RulesReader): Promise<"all" | ReadonlySet<string>> {
  const { supabase, schoolId } = actor;
  const [admin, sees, marks, keeps] = await Promise.all([
    isAdminRole(actor.role) ? Promise.resolve(true) : supabase.rpc("schools_i_admin").then((r) => (readData(r) ?? []).includes(schoolId)),
    supabase.rpc("sections_in_scope_list", { p_code: "attendance.see" }),
    supabase.rpc("sections_in_scope_list", { p_code: "attendance.mark" }),
    isAdminRole(actor.role) ? null : supabase.rpc("registers_i_keep"),
  ]);
  if (admin) return "all";
  return new Set([...(readData(sees) ?? []), ...(readData(marks) ?? []), ...((keeps && readData(keeps)) ?? [])]);
}

/**
 * The Sections whose register the person reads today: registersRead()'s, and
 * the ones open to them today only (registers_i_cover(): named for the day,
 * a substitution request taken on, or the day's first lesson), whose register the
 * attendance rule opens to them for that day. Today's views in Classes ask
 * this (#987), so an in-charge substituting in another Class's Section sees
 * its register on the day she takes it.
 */
export async function todaysRegistersRead(actor: RulesReader, today: string): Promise<"all" | ReadonlySet<string>> {
  const [reads, covers] = await Promise.all([registersRead(actor), actor.supabase.rpc("registers_i_cover")]);
  if (reads === "all") return reads;
  const covered = (readData(covers) ?? []).filter((r: { section_id: string; day: string }) => r.day === today).map((r: { section_id: string }) => r.section_id);
  return new Set([...reads, ...covered]);
}

/** Whether the person reads this one Section's register (registersRead() or todaysRegistersRead()); the Classes pages ask it before showing a Section's attendance (#987). */
export function readsRegister(reads: "all" | ReadonlySet<string>, sectionId: string): boolean {
  return reads === "all" || reads.has(sectionId);
}

/** The school's rules this year with every counted child's standing; null when the school has no current school year. */
export async function readSchoolRules(actor: RulesReader, today: string, calendars: readonly DatedCalendar[]): Promise<SchoolRules | null> {
  const { supabase, schoolId } = actor;
  const school = readData(await supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle());
  const sessionId = school?.current_session_id ?? null;
  if (!sessionId) return null;
  const session = readData(await supabase.from("academic_sessions").select("starts_on, ends_on").eq("school_id", schoolId).eq("id", sessionId).maybeSingle());
  if (!session) return null;
  const empty: SchoolRules = { classes: [], counts: { below: 0, close: 0, early: 0, met: 0 } };

  // Every row of the year's rules, the replaced and removed ones too: every save is a new row
  // (save_attendance_rule()), so a warning kept under an earlier row of the same kind, for the same Class,
  // is filed under that kind's rule in force (warningsBelongTo). The rules in force are the ones not removed.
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
  const belong = warningsBelongTo(allRows, kindOf, session.ends_on);
  const classIds = [...new Set(rules.map((r) => r.class_level_id))];

  const [levelsRead, { read: sections, perClass }] = await Promise.all([
    supabase.from("class_levels").select("id, name, sort_order, standard_level").eq("school_id", schoolId).in("id", classIds),
    sectionsOfClasses(actor, sessionId, classIds),
  ]);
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
      [...belong.keys()],
      (piece, from, to) =>
        supabase.from("attendance_warnings").select("id, rule_id, student_id, band, sent_at").eq("school_id", schoolId).in("rule_id", piece).order("id").range(from, to),
    ),
  ]);

  return schoolRules({
    sessionStarts: session.starts_on,
    sessionEnds: session.ends_on,
    classes: (readData(levelsRead) ?? []).map((l) => ({ id: l.id, name: l.name, sortOrder: l.sort_order, boardExam: sitsBoardExam(l.standard_level) })),
    sections,
    sectionsPerClass: perClass,
    rules,
    counts,
    names: new Map(names.map((n) => [n.id, n.full_name] as const)),
    open: (classLevelId, day) => schoolDayIn(calendars, day, classLevelId).open,
    markedToday: new Set(markedToday.map((m) => m.student_id)),
    placedToday: new Set(placedToday.map((p) => placeKey(p.student_id, p.section_id))),
    leaves,
    warnings: warnings.flatMap((w) => {
      const to = belong.get(w.rule_id);
      return to ? [{ ...w, rule_id: to.ruleId, before_change: to.beforeChange }] : [];
    }),
    today,
  });
}

/**
 * The Sections of these Classes this school year whose register the person
 * reads, each with its label: every one for the admin, and for anyone else the
 * Sections the register's own rule lets them see or mark (registersRead()).
 * Beside them, how many Sections each Class has this year, read or not (every
 * member of staff reads the Sections themselves), so a Class with no Section
 * is told apart from a Class whose Sections the person doesn't read.
 */
async function sectionsOfClasses(
  actor: RulesReader,
  sessionId: string,
  classIds: readonly string[],
): Promise<{ read: SchoolSection[]; perClass: ReadonlyMap<string, number> }> {
  const { supabase, schoolId } = actor;
  const [sectionsRead, reads] = await Promise.all([
    supabase
      .from("sections")
      .select("id, name, class_level_id, class_levels(name, short_name)")
      .eq("school_id", schoolId)
      .eq("session_id", sessionId)
      .in("class_level_id", [...classIds]),
    registersRead(actor),
  ]);
  const all = readData(sectionsRead) ?? [];
  const perClass = new Map<string, number>();
  for (const s of all) perClass.set(s.class_level_id, (perClass.get(s.class_level_id) ?? 0) + 1);
  const read = all
    .filter((s) => reads === "all" || reads.has(s.id))
    .map((s) => ({
      id: s.id,
      classLevelId: s.class_level_id,
      label: s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : (s.name ?? ""),
    }));
  return { read, perClass };
}

/** The Sections of these Classes this school year whose register the person reads (sectionsOfClasses()). */
async function readableSections(actor: RulesReader, sessionId: string, classIds: readonly string[]): Promise<SchoolSection[]> {
  return (await sectionsOfClasses(actor, sessionId, classIds)).read;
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

/**
 * A Board rule's shortage list (docs/attendance-rules.md, "The shortage
 * list"): the children of the Class under the line on the rule's day, in the
 * Sections whose register the person reads, with their days, the leaves the
 * family told this school year and the warnings kept under any rule of the
 * Class, each up to the rule's day. Null when there is no such Board rule in the school. Before the rule's
 * day it is empty and not final, and nothing is counted.
 */
export async function readShortageList(actor: StaffActor, ruleId: string, today: string): Promise<ShortageList | null> {
  const { supabase, schoolId } = actor;
  // A mistyped address is a page that doesn't exist, not a read that failed.
  if (!isUuid(ruleId)) return null;
  const rule = readData(
    await supabase
      .from("attendance_rules")
      .select("id, class_level_id, session_id, set_by, min_percent, counted_until, close_days, source")
      .eq("school_id", schoolId)
      .eq("id", ruleId)
      .is("removed_at", null)
      .maybeSingle(),
  );
  if (!rule || rule.set_by !== "board") return null;
  const [sessionRead, levelRead, sections] = await Promise.all([
    supabase.from("academic_sessions").select("starts_on, ends_on").eq("school_id", schoolId).eq("id", rule.session_id).maybeSingle(),
    supabase.from("class_levels").select("name").eq("school_id", schoolId).eq("id", rule.class_level_id).maybeSingle(),
    readableSections(actor, rule.session_id, [rule.class_level_id]),
  ]);
  const session = readData(sessionRead);
  const level = readData(levelRead);
  const counting = session ? ruleOf(rule, session.ends_on) : null;
  if (!session || !level || !counting) return null;
  const sectionLabels = new Map(sections.map((s) => [s.id, s.label] as const));
  const input = {
    rule: counting,
    className: level.name,
    sessionStarts: session.starts_on,
    today,
    sectionLabels,
    students: new Map<string, { name: string; admissionNo: string | null }>(),
    leaves: [],
    warnings: [],
  };
  if (today <= counting.countedUntil || sections.length === 0) return shortageList({ ...input, counts: [] });

  // Each child counted once, in the Section the register had them in on the rule's day.
  const counts = (
    await forChildren([rule.id], (_, from, to) => supabase.rpc("attendance_rule_counts", { p_rule: rule.id }).order("student_id").range(from, to))
  ).filter((c) => sectionLabels.has(c.section_id));
  const ids = counts.map((c) => c.student_id);
  const students = await forChildren(ids, (piece, from, to) =>
    supabase.from("students").select("id, full_name, admission_no").eq("school_id", schoolId).in("id", piece).order("id").range(from, to),
  );
  const named = { ...input, counts, students: new Map(students.map((s) => [s.id, { name: s.full_name, admissionNo: s.admission_no }] as const)) };
  // The evidence is read only for the children under the line.
  const below = shortageList(named).below.map((c) => c.studentId);
  if (below.length === 0) return shortageList(named);

  // Every rule of the Class this school year, a removed one included: a warning given under it was still given.
  const classRules =
    readData(
      await supabase.from("attendance_rules").select("id, min_percent").eq("school_id", schoolId).eq("session_id", rule.session_id).eq("class_level_id", rule.class_level_id),
    ) ?? [];
  const percentOf = new Map(classRules.map((r) => [r.id, r.min_percent] as const));
  const [leaves, warnings] = await Promise.all([
    forChildren(below, (piece, from, to) =>
      supabase
        .from("student_leaves")
        .select("id, student_id, starts_on, ends_on, reason, note, reason_note, withdrawn_at")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .is("withdrawn_at", null)
        .lte("starts_on", counting.countedUntil)
        .gte("ends_on", session.starts_on)
        .order("id")
        .range(from, to),
    ),
    forChildren(below, (piece, from, to) =>
      supabase
        .from("attendance_warnings")
        .select("id, rule_id, student_id, band, sent_at, request_id, told_another_way, sent_by_name")
        .eq("school_id", schoolId)
        .in("rule_id", [...percentOf.keys()])
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
  ]);
  // A child whose leaves or warnings the person cannot read comes back with none, so it is said, not "None".
  const reach = await evidenceReach(actor, below, today);
  const hiddenOf = (all: boolean, rows: readonly { student_id: string }[]) => {
    if (all) return new Set<string>();
    // A row read proves the child readable.
    const seen = new Set(rows.map((r) => r.student_id));
    return new Set(below.filter((id) => !reach.children.has(id) && !seen.has(id)));
  };
  return shortageList({
    ...named,
    leaves,
    warnings: warnings.flatMap((w) => {
      const percent = percentOf.get(w.rule_id);
      return percent === undefined ? [] : [{ ...w, min_percent: percent }];
    }),
    hidden: { leaves: hiddenOf(reach.leavesAll, leaves), warnings: hiddenOf(reach.warningsAll, warnings) },
  });
}

/** Who asks whose leaves and warnings they read: their staff row and its role, besides the sign-in and the school. */
export type EvidenceReader = Pick<StaffActor, "supabase" | "schoolId" | "staffId" | "role">;

/** Whose leaves and warnings the person reads: everyone's (the "All" flags), or else the children in `children`. */
export type EvidenceReach = { leavesAll: boolean; warningsAll: boolean; children: ReadonlySet<string> };

/** Whether the person reads this child's leaves, and their warnings. */
export const readsEvidenceOf = (reach: EvidenceReach, studentId: string) => ({
  leaves: reach.leavesAll || reach.children.has(studentId),
  warnings: reach.warningsAll || reach.children.has(studentId),
});

/**
 * Whose leaves and warnings the person reads among these children, as student_leaves_staff_read and
 * attendance_warnings_staff_read decide: every child's for the admin and the principal of the whole school (and
 * leaves for the Office); otherwise those children_i_read_leave_of() gives, a child placed today in a Section the
 * person is Class teacher of or, for a principal, in a Class they are in charge of. Asked about these children
 * only, never by reading every child the person leads: a read stops at 1,000 rows with no error, and a child cut
 * from it would read as not shown.
 */
export async function evidenceReach(actor: EvidenceReader, children: readonly string[], today: string): Promise<EvidenceReach> {
  const { supabase, schoolId, staffId } = actor;
  if (isAdminRole(actor.role)) return { leavesAll: true, warningsAll: true, children: new Set() };
  const [leaveSchools, adminOf, leads] = await Promise.all([
    supabase.rpc("schools_i_read_child_leaves"),
    supabase.rpc("schools_i_admin"),
    supabase.rpc("schools_i_principal"),
  ]);
  const leavesAll = (readData(leaveSchools) ?? []).includes(schoolId);
  const warningsAll = (readData(adminOf) ?? []).includes(schoolId) || (readData(leads) ?? []).includes(schoolId);
  if (leavesAll && warningsAll) return { leavesAll, warningsAll, children: new Set() };
  const [teaches, inCharge] = await Promise.all([
    supabase
      .from("responsibility_assignments")
      .select("section_id")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .eq("code", "class_teacher")
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    // Only a principal's in-charge reaches the children of a Class (children_i_read_leave_of()).
    actor.role === "principal"
      ? supabase
          .from("responsibility_assignments")
          .select("class_level_ids")
          .eq("school_id", schoolId)
          .eq("staff_id", staffId)
          .eq("code", "in_charge")
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`)
      : null,
  ]);
  const sections = new Set((readData(teaches) ?? []).flatMap((r) => (r.section_id ? [r.section_id] : [])));
  const classes = new Set(inCharge ? (readData(inCharge) ?? []).flatMap((r) => r.class_level_ids ?? []) : []);
  if (sections.size === 0 && classes.size === 0) return { leavesAll, warningsAll, children: new Set() };
  // Where each child is placed today; every member of staff reads places (enrollments_read).
  const places = await forChildren(children, (piece, from, to) =>
    supabase
      .from("enrollments")
      .select("student_id, section_id, sections(class_level_id)")
      .eq("school_id", schoolId)
      .in("student_id", piece)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("id")
      .range(from, to),
  );
  const reached = places.filter((p) => sections.has(p.section_id) || (p.sections !== null && classes.has(p.sections.class_level_id)));
  return { leavesAll, warningsAll, children: new Set(reached.map((p) => p.student_id)) };
}
