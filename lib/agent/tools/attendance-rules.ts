/**
 * The attendance rules of each Class, for every member of staff (the owner's
 * answers of 22 November 2026; docs/attendance-rules.md, "The Rahat bar"):
 * "Who in 10-A is below 75%?", "Where does Aarav stand against the Board's
 * rule?", "Can Aarav take three days off next week?" and "How many children
 * are below the line?", answered from the same count every screen uses
 * (lib/attendance-rules/count.ts), so the bar never says a figure the Class
 * teacher's Your Class or the principal's list does not.
 *
 * A Section's or a child's answer is the Class teacher's read
 * (app/[school]/your-class/attendance-rules-read.ts) and the school's answer
 * the principal's (app/[school]/classes/attendance-rules-read.ts), both run
 * under the person's own sign-in. The database is asked which Sections'
 * registers the person reads (sections_in_scope, as section_attendance asks
 * it), so a Section they may not read is said to be one, never answered as a
 * Section with no child under the line; the school's answer counts only the
 * Sections they read, and a Class none of whose Sections they read is said to
 * be one.
 *
 * Whether a family was warned and the leave they told are read under the
 * person's sign-in too, and fewer people read those than read a register: the
 * child's Class teacher or in-charge, the principal and the admin (and the
 * office, leaves). For anyone else they are said not to be shown, never
 * answered as "not warned" or no leave told (evidenceReach(), as the Board's
 * shortage list asks it).
 *
 * A leave being weighed ("three days off next week") is counted as the
 * family's leave form counts it (app/parent/attendance-rule-view.ts,
 * leaveLines): its school days still to come, by the calendar of the child's
 * Class, a day a leave already told covers not counted twice. Rahat only
 * informs: nothing here stops a leave or changes a mark.
 *
 * Read only. The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { evidenceReach, readSchoolRules, readsEvidenceOf, type EvidenceReach } from "@/app/[school]/classes/attendance-rules-read";
import { readSectionRules, type SectionRules } from "@/app/[school]/your-class/attendance-rules-read";
import { searchChildren, type ChildWithPlace } from "@/app/[school]/students/read";
import { leaveLines } from "@/app/parent/attendance-rule-view";
import { EARLY_DAYS, type Band, type Standing } from "@/lib/attendance-rules/count";
import type { ChildRule } from "@/lib/attendance-rules/parent";
import type { SchoolRules } from "@/lib/attendance-rules/school";
import type { ChildUnderRule, SectionRule } from "@/lib/attendance-rules/section";
import { STAFF_RULE_WORDS } from "@/lib/attendance-rules/staff";
import { addDays, daysBetween, schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { firstName } from "@/lib/notices/waiting-families";
import { ADMIN_ROLE } from "@/lib/roles";
import { dayInWords } from "@/lib/school/dates";
import { readData } from "@/lib/supabase/read-guard";
import { whereInWords } from "./children";
import { findSection, noSuchSection, type SectionRef, type StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

export const ATTENDANCE_RULES_TOOL = "attendance_rules";

/** The longest leave one read weighs. */
export const LEAVE_SPAN = 60;
/** The most children under the line, or close to it, one rule of the school's answer names. */
export const NAMES_SHOWN = 40;

export type RuleReads = {
  /** The Sections whose register the person reads ("all": the school's admin). */
  access(ctx: StaffToolContext): Promise<Set<string> | "all">;
  /** The school's calendars, which say which days are school days for each Class. */
  calendars(ctx: StaffToolContext): Promise<readonly DatedCalendar[]>;
  /** Children on the register by name or admission number, with where each is today. */
  findChildren(ctx: StaffToolContext, asked: string): Promise<{ children: ChildWithPlace[]; more: boolean }>;
  /** One Section's children against the rules of its Class this school year (the Class teacher's read). */
  section(ctx: StaffToolContext, sectionId: string, calendars: readonly DatedCalendar[]): Promise<SectionRules | null>;
  /** Every Class's rules, counted in the Sections the person reads (the principal's read). */
  school(ctx: StaffToolContext, calendars: readonly DatedCalendar[]): Promise<SchoolRules | null>;
  /** Whose leaves and warnings the person reads among these children (evidenceReach()). */
  evidence(ctx: StaffToolContext, children: readonly string[]): Promise<EvidenceReach>;
  /** For a leave being weighed: whether the child has a mark today, and the leaves told for them that touch from..to, none taken back. */
  leaveContext(ctx: StaffToolContext, studentId: string, from: string, to: string): Promise<{ markedToday: boolean; told: { startsOn: string; endsOn: string }[] }>;
};

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export const REAL_RULE_READS: RuleReads = {
  async access(ctx) {
    // As registersRead() and attendance_read: the two ticks' reach and the registers the person keeps (audit F-046).
    const [sees, marks, keeps, admin] = await Promise.all([
      ctx.db.rpc("sections_in_scope", { p_code: "attendance.see" }),
      ctx.db.rpc("sections_in_scope", { p_code: "attendance.mark" }),
      ctx.db.rpc("registers_i_keep"),
      ctx.db.rpc("schools_i_admin"),
    ]);
    if (ids(readData(admin)).includes(ctx.schoolId)) return "all";
    return new Set([...ids(readData(sees)), ...ids(readData(marks)), ...ids(readData(keeps))]);
  },
  calendars(ctx) {
    return readSchoolCalendars(ctx.db, ctx.schoolId);
  },
  findChildren(ctx, asked) {
    return searchChildren({ supabase: ctx.db, schoolId: ctx.schoolId }, asked, ctx.today);
  },
  section(ctx, sectionId, calendars) {
    return readSectionRules({ supabase: ctx.db, schoolId: ctx.schoolId }, sectionId, ctx.today, calendars);
  },
  school(ctx, calendars) {
    // The role only spares the admin a question the database answers anyway (schools_i_admin).
    return readSchoolRules({ supabase: ctx.db, schoolId: ctx.schoolId, role: ctx.who.admin ? ADMIN_ROLE : "" }, ctx.today, calendars);
  },
  async evidence(ctx, children) {
    if (ctx.who.admin) return { leavesAll: true, warningsAll: true, children: new Set() };
    // No child to ask about, nothing to read.
    if (children.length === 0) return { leavesAll: false, warningsAll: false, children: new Set() };
    const me = readData(await ctx.db.from("staff").select("id, role").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle());
    if (!me) return { leavesAll: false, warningsAll: false, children: new Set() };
    return evidenceReach({ supabase: ctx.db, schoolId: ctx.schoolId, staffId: me.id, role: me.role }, children, ctx.today);
  },
  async leaveContext(ctx, studentId, from, to) {
    const [marked, leaves] = await Promise.all([
      ctx.db.from("attendance").select("student_id").eq("school_id", ctx.schoolId).eq("student_id", studentId).eq("day", ctx.today),
      ctx.db
        .from("student_leaves")
        .select("starts_on, ends_on")
        .eq("school_id", ctx.schoolId)
        .eq("student_id", studentId)
        .is("withdrawn_at", null)
        .lte("starts_on", to)
        .gte("ends_on", from),
    ]);
    return {
      markedToday: (readData(marked) ?? []).length > 0,
      told: (readData(leaves) ?? []).map((l) => ({ startsOn: l.starts_on, endsOn: l.ends_on })),
    };
  },
};

const W = STAFF_RULE_WORDS;
const inWords = (iso: string) => dayInWords(iso) ?? iso;

/** The words the tool hands back, beside the screens' own (STAFF_RULE_WORDS). */
export const RULE_TOOL_WORDS = {
  every: "Every day away counts as away, leave included; the medical-leave days are kept apart as the evidence a shortage case to the Board needs.",
  noRule: (className: string) => `${className} has no attendance rule this school year.`,
  noRules: "No Class has an attendance rule this school year.",
  noYear: "The school has no current school year.",
  notCounted: (name: string, rule: string) => `${name} is not counted under ${rule}: the rule's day has passed and ${name} was not in this Section on it.`,
  notPlaced: (name: string, where: string) => `${name} is not in a Section today (${where}), so no attendance rule counts them.`,
  notReadable: (label: string) => `This person does not see ${label}'s attendance.`,
  noSectionRead: "This person reads the register of no Section in a Class with a rule, so no child is counted under the rules for them.",
  classNotRead: (className: string) => `This person does not see the attendance of any Section of ${className}, so its children are not counted for them.`,
  noSection: (className: string) => `${className} has no Section this school year.`,
  notWarned: "Not warned yet",
  warningsHidden: "Not shown to this person: the child's Class teacher, the principal and the admin see whether the family was warned.",
  leavesHidden:
    "The leave the family told is not shown to this person, so it is not taken off the days the child can still miss; the child's Class teacher, the office, the principal and the admin see it.",
  leaveWeighHidden: "The leave the family already told is not shown to this person, so a day it covers may be counted here as a new day away.",
  tooMany: (asked: string) => `More children match "${asked}" than Rahat looked through. Ask the person for the child's full name or admission number.`,
  leaveNoDays: (name: string) => `None of these days is a school day still to come for ${name}, or a leave already told covers them, so the leave changes nothing under the rules.`,
  leaveAfter: (until: string) => `This leave falls after ${until}, the last day any of the rules is counted up to, so it doesn't count under them.`,
  leaveNoVerdict: `Too few days are marked for a verdict yet: Rahat gives one once ${EARLY_DAYS} days are marked.`,
  leaveOnly: "Rahat only informs: a leave is never stopped by a rule.",
  allHaveVerdict: "Every child counted has enough days marked for a verdict.",
  someEarly: (n: number, total: number) =>
    n === total
      ? total === 1
        ? "The 1 child counted has too few days marked for a verdict yet."
        : `None of the ${total} children counted has enough days marked for a verdict yet.`
      : `${n} of the ${total} children counted ${n === 1 ? "has" : "have"} too few days marked for a verdict yet.`,
};
const T = RULE_TOOL_WORDS;

/** A rule's line: "The Board's rule: at least 75%, counted up to 1 January 2027." */
const ruleLine = (r: Pick<SectionRule, "setBy" | "minPercent" | "countedUntil">) => W.rule(W.kinds[r.setBy], r.minPercent, inWords(r.countedUntil));

/** What the person reads of a child beyond the register: the family's leave, and the warnings kept. */
type Sees = { leaves: boolean; warnings: boolean };

/** A child's days and standing under one rule, for the model. */
function standingOut(child: ChildUnderRule, sees: Sees) {
  const s: Standing = child.standing;
  return {
    whereTheyStand: W.band[s.band],
    standing: W.child(s, child.toldAhead),
    daysMarked: s.marked,
    inSchool: s.present,
    // The days away, each kind apart and their sum, so a model never reads the medical days as inside the leave.
    daysAway: s.absent + s.approvedLeave + s.medicalLeave,
    absent: s.absent,
    leaveNotMedical: s.approvedLeave,
    medicalLeave: s.medicalLeave,
    // Below zero, no number of days in school brings the child back to the line by the rule's day; meeting
    // the line with 0 to miss is no school day left before it (lib/attendance-rules/count.ts).
    ...(s.canMiss !== null && s.band !== "early"
      ? s.canMiss < 0
        ? { cannotReachIt: true }
        : s.band === "met" && s.canMiss === 0
          ? { noSchoolDaysLeft: true }
          : { canStillMiss: s.canMiss }
      : {}),
    ...(sees.leaves ? (child.toldAhead > 0 ? { leaveAlreadyToldSchoolDays: child.toldAhead } : {}) : { leaveTold: T.leavesHidden }),
    familyWarned: !sees.warnings ? T.warningsHidden : child.warned ? W.warned(child.warned.band, inWords(child.warned.on)) : T.notWarned,
  };
}

/** The same, named: one child among a Section's. */
const childUnder = (child: ChildUnderRule, reach: EvidenceReach) => ({ name: child.name, ...standingOut(child, readsEvidenceOf(reach, child.studentId)) });

/**
 * How many children a count holds, and how many of them have too few days
 * marked for a verdict, both said outright, so the bar never works out either
 * from the rule that a child with too few days gets none (#998). Nothing when
 * no child is counted: summaryOf() says so.
 */
const countedOf = (counts: Record<Band, number>) => {
  const total = counts.below + counts.close + counts.met + counts.early;
  if (total === 0) return {};
  return { childrenCounted: total, verdicts: counts.early === 0 ? T.allHaveVerdict : T.someEarly(counts.early, total) };
};

/** "2 below the line, 1 close to it, 30 meet it." */
const summaryOf = (counts: Record<Band, number>) => {
  const total = counts.below + counts.close + counts.met + counts.early;
  if (total === 0) return W.noChildren;
  if (counts.below + counts.close + counts.early === 0) return W.everyoneMeets;
  return W.summary(counts);
};

/**
 * A child's school days in from..to by the calendar of their Class, and those
 * a leave already told covers from the first day still to come (today, or
 * tomorrow once today is marked), as the family's leave form counts them.
 */
export function leaveDaysOf(
  calendars: readonly DatedCalendar[],
  classLevelId: string,
  from: string,
  to: string,
  today: string,
  markedToday: boolean,
  told: readonly { startsOn: string; endsOn: string }[],
): { openDays: string[]; toldDays: string[] } {
  const first = markedToday ? addDays(today, 1) : today;
  const openDays: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (schoolDayIn(calendars, day, classLevelId).open) openDays.push(day);
  }
  const toldDays = openDays.filter((d) => d >= first && told.some((l) => l.startsOn <= d && d <= l.endsOn));
  return { openDays, toldDays };
}

export function attendanceRuleTools(ctx: StaffToolContext, reads: RuleReads = REAL_RULE_READS): AnyRahatTool[] {
  let access: Promise<Set<string> | "all"> | null = null;
  let calendars: Promise<readonly DatedCalendar[]> | null = null;
  const reach = () => (access ??= reads.access(ctx));
  const days = () => (calendars ??= reads.calendars(ctx));
  const readsSection = async (s: SectionRef) => {
    const may = await reach();
    return may === "all" || may.has(s.id);
  };

  /** The child the model named, as a child placed in a Section the person reads today, or what to hand back instead. */
  async function childAsked(asked: string, section: string | null): Promise<{ child: ChildWithPlace; section: SectionRef } | { output: unknown; line: string }> {
    const sections = await ctx.sections();
    let within: SectionRef | null = null;
    if (section) {
      within = findSection(sections, section);
      if (!within) return noSuchSection(sections, section);
    }
    const found = await reads.findChildren(ctx, asked);
    const key = asked.normalize("NFC").trim().toLowerCase();
    // An admission number names one child; anything else may match a child past the ones the search handed back.
    const byNumber = found.children.filter((c) => c.admissionNo?.trim().toLowerCase() === key);
    const sectionOf = (c: ChildWithPlace) => (c.place.kind === "in" ? findSection(sections, c.place.label) : null);
    let children = within ? found.children.filter((c) => sectionOf(c)?.id === within!.id) : found.children;
    const exact = children.filter((c) => c.name.normalize("NFC").trim().toLowerCase() === key || c.admissionNo?.trim().toLowerCase() === key);
    if (exact.length === 1) children = exact;
    if (!within && children.length > 1) {
      // Namesakes in Sections the person doesn't read are no help: ask only among the ones they do.
      const may = await reach();
      const readable = children.filter((c) => {
        const at = sectionOf(c);
        return at !== null && (may === "all" || may.has(at.id));
      });
      if (readable.length > 0) children = readable;
    }
    // The search hands back the first children in name order; past them may be the child, or a namesake.
    if (found.more && children.length <= 1 && !(byNumber.length === 1 && children[0]?.id === byNumber[0]!.id)) {
      return { output: { askWhich: T.tooMany(asked) }, line: "Too many children match" };
    }
    if (children.length === 0) {
      return { output: { notFound: within ? `No child called "${asked}" is in ${within.label} today.` : `No child called "${asked}" is on the register.` }, line: "No such child" };
    }
    if (children.length > 1) {
      return {
        output: {
          askWhich: `More than one child matches "${asked}". Ask the person which child they mean.`,
          children: children.map((c) => `${c.name}${c.admissionNo ? ` (${c.admissionNo})` : ""}, ${whereInWords(c.place)}`),
          ...(found.more ? { more: "More children match than these." } : {}),
        },
        line: "Several children match",
      };
    }
    const child = children[0]!;
    const placed = sectionOf(child);
    if (!placed) return { output: { notCounted: T.notPlaced(child.name, whereInWords(child.place)) }, line: "Not in a Section today" };
    if (!(await readsSection(placed))) return { output: { notAllowed: T.notReadable(placed.label) }, line: "Not their Section's attendance" };
    return { child, section: placed };
  }

  const tool: RahatTool<{ section: string | null; child: string | null; from: string | null; to: string | null }> = {
    name: ATTENDANCE_RULES_TOOL,
    does: "read",
    description:
      "The attendance rules of each Class this school year (the Board's, such as at least 75% for Class 10 counted up to 1 January, and the school's own) and where children stand against them, counted from the register as every screen counts them: every day away counts as away, leave included, with the medical-leave days apart. Give a child (name or admission number; add their Section when two children share the name) for that child: their figure under each rule, the school days they can still miss and still meet it, and whether the family was warned. Add the first and last day of a leave being thought of (\"Can Aarav take three days off next week?\") to also say what that leave would do to each rule; a rule only informs and never stops a leave. Give a Section alone for its children, those under the line and close to it named. Give neither for the whole school, Class by Class, in the Sections whose register the person reads. Children with too few days marked get no verdict yet; the answers for a Section and for the whole school say how many children they count and how many of them have too few days marked, so say those numbers as given and never work them out.",
    input: z.object({
      section: z.string().trim().min(1).max(40).nullable().describe('A Section\'s label as the school writes it, such as "10-A"; null for the whole school, or for a child found by name'),
      child: z.string().trim().min(1).max(80).nullable().describe("One child, by name or admission number; null for a Section or the whole school"),
      from: z.iso.date().nullable().describe("With a child: the first day of a leave being thought of, YYYY-MM-DD; otherwise null"),
      to: z.iso.date().nullable().describe("With a child: the last day of that leave, YYYY-MM-DD; otherwise null"),
    }),
    async run({ section, child, from, to }) {
      const leave = from !== null || to !== null;
      if (leave) {
        if (!child) return { output: { notRead: "Name the child the leave is for." }, line: "No child for the leave" };
        if (from === null || to === null) return { output: { notRead: "Give both the leave's first and last day." }, line: "Half a leave" };
        if (to < from) return { output: { notRead: "The leave's last day comes before its first." }, line: "Days the wrong way round" };
        if (daysBetween(from, to) + 1 > LEAVE_SPAN) return { output: { notRead: `Ask about a leave of at most ${LEAVE_SPAN} days.` }, line: "Too long a leave" };
        if (to < ctx.today) return { output: { notRead: `That leave is over (today is ${ctx.today}): a leave is weighed against the days still to come.` }, line: "A leave already over" };
      }

      // ── One child ──
      if (child) {
        const found = await childAsked(child, section);
        if (!("child" in found)) return found;
        const cal = await days();
        const rules = await reads.section(ctx, found.section.id, cal);
        if (!rules) return { output: { notFound: `${found.section.label} is not a Section of this school year.` }, line: "No such Section" };
        const name = found.child.name;
        if (rules.rules.length === 0) return { output: { child: name, section: rules.label, noRule: T.noRule(rules.className) }, line: `No rule for ${rules.className}` };
        const under = rules.rules.map((r) => ({ rule: r, me: r.children.find((c) => c.studentId === found.child.id) ?? null }));
        const sees = readsEvidenceOf(await reads.evidence(ctx, [found.child.id]), found.child.id);

        let thisLeave: Record<string, unknown> | null = null;
        if (leave) {
          const lc = await reads.leaveContext(ctx, found.child.id, from!, to!);
          const { openDays, toldDays } = leaveDaysOf(cal, rules.classLevelId, from!, to!, ctx.today, lc.markedToday, lc.told);
          const counted: ChildRule[] = under.flatMap(({ rule, me }) => (me ? [{ ...rule, standing: me.standing, toldAhead: me.toldAhead }] : []));
          const first = firstName(name);
          const lines = leaveLines(first, { today: ctx.today, markedToday: lc.markedToday, openDays, toldDays, rules: counted }, [], from!, to!);
          const firstToCome = lc.markedToday ? addDays(ctx.today, 1) : ctx.today;
          const newDays = openDays.filter((d) => d >= firstToCome && !toldDays.includes(d));
          // The last day any rule counts up to: a leave after it is counted under none.
          const last = rules.rules.reduce((m, r) => (r.countedUntil > m ? r.countedUntil : m), "");
          const why = newDays.length === 0 ? T.leaveNoDays(first) : newDays.every((d) => d > last) ? T.leaveAfter(inWords(last)) : T.leaveNoVerdict;
          thisLeave = {
            days: from === to ? inWords(from!) : `${inWords(from!)} to ${inWords(to!)}`,
            schoolDaysStillToCome: newDays.length,
            whatItDoes: lines.length > 0 ? lines : [why],
            ...(sees.leaves ? {} : { leaveTold: T.leaveWeighHidden }),
            note: T.leaveOnly,
          };
        }

        return {
          output: {
            child: name,
            section: rules.label,
            rules: under.map(({ rule, me }) => ({
              rule: ruleLine(rule),
              ...(rule.source ? { source: rule.source } : {}),
              ...(me ? standingOut(me, sees) : { notCounted: T.notCounted(name, W.kindsInline[rule.setBy] + " rule") }),
            })),
            ...(thisLeave ? { thisLeave } : {}),
            note: T.every,
          },
          line: `${name} against ${rules.rules.length} ${rules.rules.length === 1 ? "rule" : "rules"}${leave ? ", with a leave" : ""}`,
        };
      }

      // ── One Section ──
      if (section) {
        const sections = await ctx.sections();
        const found = findSection(sections, section);
        if (!found) return noSuchSection(sections, section);
        if (!(await readsSection(found))) return { output: { notAllowed: T.notReadable(found.label) }, line: "Not their Section's attendance" };
        const rules = await reads.section(ctx, found.id, await days());
        if (!rules) return { output: { notFound: `${found.label} is not a Section of this school year.` }, line: "No such Section" };
        if (rules.rules.length === 0) return { output: { section: rules.label, noRule: T.noRule(rules.className) }, line: `No rule for ${rules.className}` };
        const named = rules.rules.flatMap((r) => r.children.filter((c) => c.standing.band === "below" || c.standing.band === "close").map((c) => c.studentId));
        const evidence = await reads.evidence(ctx, [...new Set(named)]);
        return {
          output: {
            section: rules.label,
            className: rules.className,
            rules: rules.rules.map((r) => ({
              rule: ruleLine(r),
              ...(r.source ? { source: r.source } : {}),
              summary: summaryOf(r.counts),
              ...countedOf(r.counts),
              belowTheLine: r.children.filter((c) => c.standing.band === "below").map((c) => childUnder(c, evidence)),
              closeToIt: r.children.filter((c) => c.standing.band === "close").map((c) => childUnder(c, evidence)),
              meetIt: r.counts.met,
              tooFewDaysToSay: r.children.filter((c) => c.standing.band === "early").map((c) => c.name),
            })),
            note: T.every,
          },
          line: `${rules.label}: ${rules.rules.map((r) => `${r.counts.below} below ${r.minPercent}%`).join(", ")}`,
        };
      }

      // ── The whole school ──
      const school = await reads.school(ctx, await days());
      if (!school) return { output: { notRead: T.noYear }, line: "No school year" };
      if (school.classes.length === 0) return { output: { noRule: T.noRules }, line: "No rules this year" };
      // Whether the person reads a Class is told by its Sections they read, not by the Sections with a child
      // counted; a Class with no Section this year is said to have none, whoever asks.
      const readsAny = school.classes.some((k) => k.sectionsRead > 0) || school.classes.every((k) => k.sectionsThisYear === 0);
      type Across = SchoolRules["classes"][number]["rules"][number];
      const inBand = (band: Band, r: Across) => r.sections.flatMap((s) => s.children.filter((c) => c.standing.band === band).map((c) => ({ c, section: s.label })));
      const shown = school.classes.flatMap((k) => k.rules.flatMap((r) => [...inBand("below", r).slice(0, NAMES_SHOWN), ...inBand("close", r).slice(0, NAMES_SHOWN)]));
      const evidence = await reads.evidence(ctx, [...new Set(shown.map(({ c }) => c.studentId))]);
      const named = (band: Band, r: Across) => {
        const all = inBand(band, r);
        const list = all.slice(0, NAMES_SHOWN).map(({ c, section }) => ({
          name: c.name,
          section,
          standing: W.child(c.standing, c.toldAhead),
          ...(readsEvidenceOf(evidence, c.studentId).leaves ? {} : { leaveTold: T.leavesHidden }),
        }));
        return { list, more: Math.max(0, all.length - NAMES_SHOWN) };
      };
      return {
        output: {
          ...(readsAny ? {} : { note: T.noSectionRead }),
          // Each child once, at the worst band any rule gives them.
          school: summaryOf(school.counts),
          ...countedOf(school.counts),
          classes: school.classes.map((k) => {
            if (k.sectionsRead === 0) {
              return {
                className: k.className,
                rules: k.rules.map(ruleLine),
                ...(k.sectionsThisYear === 0 ? { noSection: T.noSection(k.className) } : { notRead: T.classNotRead(k.className) }),
              };
            }
            return {
              className: k.className,
              children: summaryOf(k.counts),
              ...countedOf(k.counts),
              rules: k.rules.map((r) => {
                const below = named("below", r);
                const close = named("close", r);
                return {
                  rule: ruleLine(r),
                  ...(r.source ? { source: r.source } : {}),
                  summary: summaryOf(r.counts),
                  ...countedOf(r.counts),
                  sections: r.sections.map((s) => ({ section: s.label, summary: summaryOf(s.counts) })),
                  belowTheLine: below.list,
                  ...(below.more > 0 ? { moreBelow: `${below.more} more below the line; ask for one Section to read them.` } : {}),
                  closeToIt: close.list,
                  ...(close.more > 0 ? { moreClose: `${close.more} more close to it; ask for one Section to read them.` } : {}),
                };
              }),
            };
          }),
          every: T.every,
        },
        line: `${school.counts.below} below the line, ${school.counts.close} close, in ${school.classes.length} ${school.classes.length === 1 ? "Class" : "Classes"}`,
      };
    },
  };

  return [tool];
}
