/**
 * The Board's shortage list (the owner's answer 4a of 22 November 2026;
 * docs/attendance-rules.md, "The shortage list"): from the day after a Board
 * rule's day (2 January, for CBSE's 75% counted up to 1 January) the
 * principal and the admin get the children of the Class who were under the
 * line on that day, each with their days in school, the days away of each
 * kind (medical leave apart), the leaves the family told with their reasons,
 * and the warnings the school kept up to that day, ready to download. It is the evidence a
 * shortage case to the Board needs; Rahat does not send it to the Board or
 * fill the Board's form, which come later as their own small flow.
 *
 * The register stays open for corrections for seven days (correctableUntil() in ./count.ts),
 * so for a week after the rule's day the list says it can still change, and
 * it always follows the register as it stands.
 *
 * Pure: no Supabase, no React.
 */
import { addDays } from "@/lib/calendar/days";
import { escapeCSVField, UTF8_BOM } from "@/lib/csv";
import { leaveDays, REASON_WORDS, isLeaveReason } from "@/lib/children-leave/leave";
import { dayInWords } from "@/lib/school/dates";
import type { InfoItem } from "@/lib/waiting/information";
import { correctableUntil, shownPercent, standingOf, type AttendanceRule, type Standing } from "./count";
import { dayInIndia } from "./section";
import type { SchoolCountRow } from "./school";

/** A leave the family told, as student_leaves holds it. */
export type ShortageLeaveRow = {
  student_id: string;
  starts_on: string;
  ends_on: string;
  reason: string | null;
  note: string | null;
  reason_note: string | null;
  withdrawn_at: string | null;
};

/** A warning the school kept under any rule of the Class this year, as attendance_warnings holds it, with that rule's line. */
export type ShortageWarningRow = {
  student_id: string;
  band: string;
  sent_at: string;
  request_id: string | null;
  told_another_way: string | null;
  sent_by_name: string;
  min_percent: number;
};

export type ShortageLeave = { startsOn: string; endsOn: string; reason: string | null; words: string | null };
export type ShortageWarning = { on: string; band: "close" | "below"; percent: number; byMessage: boolean; words: string | null; by: string };

export type ShortageChild = {
  studentId: string;
  name: string;
  admissionNo: string | null;
  section: string;
  standing: Standing;
  leaves: ShortageLeave[];
  warnings: ShortageWarning[];
  /**
   * The person cannot read this child's leaves, or warnings: outside the admin and the principal of the whole
   * school, they are read only for a child placed today in the person's own Section or the Classes they are in
   * charge of, while the list holds every child of the Sections whose register the person reads, where the
   * register had them on the rule's day. Said in place of "None", which would tell the Board the family told
   * nothing or the school warned nobody.
   */
  leavesHidden: boolean;
  warningsHidden: boolean;
};

export type ShortageList = {
  rule: AttendanceRule;
  className: string;
  /** The rule's day has passed: the list is made. */
  final: boolean;
  /** The day after the rule's day, when the list is made. */
  readyOn: string;
  /** The last day the register up to the rule's day can still be corrected, while it can; null after. */
  correctableUntil: string | null;
  /** The children counted under the rule in the Sections the person reads. */
  counted: number;
  /** Under the line on the rule's day, by Section and then name. */
  below: ShortageChild[];
  /** Counted, with no day marked: Rahat cannot say. */
  noDays: { studentId: string; name: string; section: string }[];
};

const isBand = (band: string): band is "close" | "below" => band === "close" || band === "below";
const order = (a: { section: string; name: string }, b: { section: string; name: string }) =>
  a.section.localeCompare(b.section, "en-IN", { numeric: true }) || a.name.localeCompare(b.name, "en");

/** The list for a rule, from its counts once its day has passed; before that, empty and not final. */
export function shortageList(input: {
  rule: AttendanceRule;
  className: string;
  sessionStarts: string;
  today: string;
  counts: readonly SchoolCountRow[];
  /** Each Section's label, for the Sections the person reads. */
  sectionLabels: ReadonlyMap<string, string>;
  students: ReadonlyMap<string, { name: string; admissionNo: string | null }>;
  leaves: readonly ShortageLeaveRow[];
  warnings: readonly ShortageWarningRow[];
  /** The children whose leaves, and whose warnings, the person cannot read. */
  hidden?: { leaves: ReadonlySet<string>; warnings: ReadonlySet<string> };
}): ShortageList {
  const { rule, today } = input;
  const final = today > rule.countedUntil;
  const counted = input.counts.filter((c) => input.sectionLabels.has(c.section_id));
  const base = {
    rule,
    className: input.className,
    final,
    readyOn: addDays(rule.countedUntil, 1),
    correctableUntil: correctableUntil(rule.countedUntil, today),
    counted: counted.length,
  };
  if (!final) return { ...base, below: [], noDays: [] };

  const below: ShortageChild[] = [];
  const noDays: ShortageList["noDays"] = [];
  for (const c of counted) {
    const standing = standingOf(
      { present: c.present, absent: c.absent, approvedLeave: c.approved_leave, medicalLeave: c.medical_leave },
      rule,
      today,
      0,
    );
    const who = input.students.get(c.student_id);
    const child = { studentId: c.student_id, name: who?.name ?? "", section: input.sectionLabels.get(c.section_id) ?? "" };
    if (standing.marked === 0) {
      noDays.push(child);
      continue;
    }
    if (standing.band !== "below") continue;
    below.push({
      ...child,
      admissionNo: who?.admissionNo ?? null,
      standing,
      leaves: input.leaves
        .filter((l) => l.student_id === c.student_id && l.withdrawn_at === null && l.starts_on <= rule.countedUntil && l.ends_on >= input.sessionStarts)
        .sort((a, b) => a.starts_on.localeCompare(b.starts_on))
        // The teller's words, and the words given with a reason that came later.
        .map((l) => ({ startsOn: l.starts_on, endsOn: l.ends_on, reason: l.reason, words: [l.note, l.reason_note].filter(Boolean).join(" / ") || null })),
      // As the leaves, only what the school had done by the rule's day is evidence for it.
      warnings: input.warnings
        .filter((w) => w.student_id === c.student_id && isBand(w.band) && dayInIndia(w.sent_at) <= rule.countedUntil)
        .sort((a, b) => a.sent_at.localeCompare(b.sent_at))
        .map((w) => ({
          on: dayInIndia(w.sent_at),
          band: w.band as "close" | "below",
          percent: w.min_percent,
          byMessage: w.request_id !== null,
          words: w.told_another_way,
          by: w.sent_by_name,
        })),
      leavesHidden: input.hidden?.leaves.has(c.student_id) ?? false,
      warningsHidden: input.hidden?.warnings.has(c.student_id) ?? false,
    });
  }
  return { ...base, below: below.sort(order), noDays: noDays.sort(order) };
}

const inWords = (iso: string) => dayInWords(iso) ?? iso;

export const SHORTAGE_WORDS = {
  crumb: (className: string) => `Shortage list, ${className}`,
  tabTitle: (className: string) => `Shortage list, ${className} — Rahat`,
  heading: (className: string, percent: number, until: string) => `${className}: under ${percent}% on ${until}`,
  notYet: (day: string) => `The list is made once the rule's day has passed, on ${day}.`,
  /** Each day stays open for a week (lib/attendance/register.ts), so only the last few days up to the rule's day can still change. */
  correctable: (day: string, until: string) =>
    `The register for the last few days up to ${day} can still be corrected until ${until}. The list follows the register as it stands.`,
  /**
   * Above the table: the leaves and warnings listed are those up to the rule's day, as the Board's case needs,
   * so a warning kept later, which Classes › Attendance rules shows, is not among them.
   */
  evidenceUpTo: (until: string) => `Leaves and warnings up to ${until}, the rule's day.`,
  summary: (below: number, counted: number, percent: number, until: string) =>
    counted === 0
      ? "No child is counted under it in a Section whose register you read."
      : below === 0
        ? `None of the ${counted} children counted was under ${percent}% on ${until}.`
        : `${below} of the ${counted} children counted ${below === 1 ? "was" : "were"} under ${percent}% on ${until}.`,
  cols: {
    name: "Name",
    admission: "Admission no.",
    section: "Section",
    inSchool: "In school",
    marked: "Days marked",
    percent: "Attendance",
    absent: "Absent",
    leave: "On leave",
    medical: "Medical leave",
    told: "Leaves told",
    warned: "Warnings kept",
  },
  inSchool: (present: number, marked: number) => `${present} of ${marked}`,
  none: "None",
  /** In place of the leaves or the warnings of a child the person cannot read them for. */
  hidden: "Not shown to you. The principal or the admin sees them.",
  leave: (l: ShortageLeave) => {
    const reason = l.reason && isLeaveReason(l.reason) ? REASON_WORDS[l.reason] : "No reason given";
    // The year always, since the school year crosses two and the file goes outside the school.
    const days = l.startsOn.slice(0, 4) === l.endsOn.slice(0, 4) ? `${leaveDays(l.startsOn, l.endsOn)} ${l.startsOn.slice(0, 4)}` : leaveDays(l.startsOn, l.endsOn);
    return `${days}, ${reason}${l.words ? `: ${l.words}` : ""}`;
  },
  warning: (w: ShortageWarning) =>
    `${inWords(w.on)}, ${w.band === "below" ? `under ${w.percent}%` : `close to ${w.percent}%`}, ${w.byMessage ? "a letter in Rahat" : `told another way: ${w.words ?? ""}`} (${w.by})`,
  noDays: (children: string) => `No day is marked for ${children}, so Rahat can't say whether they meet it.`,
  download: "Download the list",
  downloadHint: "A CSV file of the same list, which opens in Excel or Google Sheets.",
  note: "Every day away counts as away, leave included. The medical-leave days, the leaves told and the warnings are listed as the evidence a shortage case to the Board needs; Rahat does not send this list to the Board or fill its form.",
  link: "See the shortage list",
  linkLabel: (className: string) => `See the shortage list for ${className}`,
  fileName: (className: string, until: string) => `Shortage list, ${className}, ${until}.csv`,
  info: {
    what: (className: string, percent: number, until: string) => `Shortage list for ${className}: the children under the Board's ${percent}% on ${until}`,
    detail: "Attendance rules",
    action: "See the list",
  },
};

const W = SHORTAGE_WORDS;

/**
 * The list as a CSV file: one row a child, the columns of the page, the leaves and warnings each in one cell.
 * RFC 4180 with CRLF line ends, the UTF-8 mark first so Excel on Windows reads Hindi names rightly, and the
 * formula guard on every field (lib/csv.ts).
 */
export function shortageCsv(list: ShortageList): string {
  const header = [W.cols.name, W.cols.admission, W.cols.section, W.cols.inSchool, W.cols.marked, W.cols.percent, W.cols.absent, W.cols.leave, W.cols.medical, W.cols.told, W.cols.warned];
  const rows = list.below.map((c) => [
    c.name,
    c.admissionNo ?? "",
    c.section,
    c.standing.present,
    c.standing.marked,
    shownPercent(c.standing.percent ?? 0),
    c.standing.absent,
    c.standing.approvedLeave,
    c.standing.medicalLeave,
    c.leavesHidden ? W.hidden : c.leaves.map(W.leave).join("; "),
    c.warningsHidden ? W.hidden : c.warnings.map(W.warning).join("; "),
  ]);
  return UTF8_BOM + [header, ...rows].map((r) => r.map((v) => escapeCSVField(v)).join(",")).join("\r\n") + "\r\n";
}

/** A Board rule of this school year, its day the school year's last when it names none, for "For your information". */
export type ShortageNews = { ruleId: string; classLevelId: string; className: string; minPercent: number; countedUntil: string };

/**
 * The principal's and the admin's item for each list made in the last 30 days, arriving at midnight in India on its day.
 * Keyed by the Class and the day, not the rule: a change to a rule is a new row, and a list cleared stays cleared
 * unless the day it counts up to changed.
 */
export function shortageInfoItems(slug: string, news: readonly ShortageNews[], today: string): InfoItem[] {
  return news
    .filter((n) => n.countedUntil < today && addDays(n.countedUntil, 30) >= today)
    .map((n) => ({
      key: `attendance-shortage:${n.classLevelId}:${n.countedUntil}`,
      what: W.info.what(n.className, n.minPercent, inWords(n.countedUntil)),
      detail: W.info.detail,
      arrivedAt: `${addDays(n.countedUntil, 1)}T00:00:00+05:30`,
      href: shortageHref(slug, n.ruleId),
      action: W.info.action,
    }));
}

/** Where a Board rule's shortage list is. */
export function shortageHref(slug: string, ruleId: string): string {
  return `/${slug}/classes/attendance-rules/${ruleId}`;
}
