/**
 * A Section's children against the attendance rules of its Class, for the
 * Class teacher (the owner's answer 2a of 22 November 2026;
 * docs/attendance-rules.md): each child's standing under each rule by the one
 * counting rule (./count.ts), the warnings the family was already given, and
 * which children still need one.
 *
 * A child needs a warning while they are close to a rule's line or below it
 * and the family has had no warning about that rule at that band or a worse
 * one: a family warned "close" is warned again once the child falls below,
 * and a family warned "below" is not asked about again for that rule, until
 * the rule changes (warningsBelongTo; audit F-050).
 *
 * Pure: no Supabase, no React.
 */
import { addDays } from "@/lib/calendar/days";
import { schoolDaysToCome, standingOf, type AttendanceRule, type Band, type RuleKind, type Standing } from "./count";

/** An attendance rule of the Section's Class, as attendance_rules holds it, with its school year's last day. */
export type SectionRuleRow = {
  id: string;
  set_by: string;
  min_percent: number;
  counted_until: string | null;
  close_days: number;
  source: string | null;
};

/** One child's days under a rule, as attendance_rule_counts() gives them. */
export type RuleCountRow = {
  student_id: string;
  present: number;
  absent: number;
  approved_leave: number;
  medical_leave: number;
};

/**
 * A warning a family was given, as attendance_warnings holds it, filed under the rule in force of its kind
 * (warningsBelongTo). `before_change` marks one given before that rule last changed: it no longer counts as a
 * warning about the rule as it stands.
 */
export type WarningRow = { rule_id: string; student_id: string; band: string; sent_at: string; before_change?: boolean };

/** A row of a Class's attendance rules this school year, the replaced and removed ones too, as attendance_rules holds it. */
export type KeptRuleRow = Pick<SectionRuleRow, "id" | "set_by" | "min_percent" | "counted_until" | "close_days"> & { removed_at: string | null };

/** What the warnings kept under one row of the rules count for: the rule in force of its kind, and whether they came before its last change. */
export type WarningsBelong = { ruleId: string; beforeChange: boolean };

/**
 * For every row of a Class's rules this school year whose kind has a rule in force, the rule its warnings are filed
 * under. Harsh, 5 December 2026 (audit F-050): every change of a rule asks the Class teacher again. A change is a
 * new line, a new day the rule is counted up to, or new "close" days; correcting only where it comes from is not
 * (the coordinator's reading of 8 December 2026), so no family gets a second letter over a typo.
 *
 * Every save is a new row and the row it replaces is marked removed in the same step (save_attendance_rule()), and
 * only one row of a kind is in force at a time, so a kind's removed rows, newest removal first, are its earlier
 * saves, newest first. Walking back from the rule in force, the warnings under each save count for it until the
 * first save whose rule was different; from there on they were given before the rule changed. A rule with no day
 * of its own is counted to the school year's last day (`yearEnds`), so naming that day is no change.
 */
export function warningsBelongTo<R extends KeptRuleRow>(rows: readonly R[], kindOf: (r: R) => string, yearEnds: string): Map<string, WarningsBelong> {
  const sameRule = (a: R, b: R) =>
    a.min_percent === b.min_percent && (a.counted_until ?? yearEnds) === (b.counted_until ?? yearEnds) && a.close_days === b.close_days;
  const belong = new Map<string, WarningsBelong>();
  for (const now of rows.filter((r) => r.removed_at === null)) {
    belong.set(now.id, { ruleId: now.id, beforeChange: false });
    const earlier = rows
      .filter((r) => r.removed_at !== null && kindOf(r) === kindOf(now))
      .sort((a, b) => Date.parse(b.removed_at!) - Date.parse(a.removed_at!));
    let changed = false;
    for (const r of earlier) {
      changed ||= !sameRule(r, now);
      belong.set(r.id, { ruleId: now.id, beforeChange: changed });
    }
  }
  // In the rows' own order, so the list of rules asked about reads the same as before.
  return new Map(rows.filter((r) => belong.has(r.id)).map((r) => [r.id, belong.get(r.id)!]));
}

/** A leave told for a child: its days, and whether it was taken back. */
export type LeaveRow = { student_id: string; starts_on: string; ends_on: string; withdrawn_at: string | null };

export type SectionChild = { studentId: string; name: string };

export type ChildUnderRule = SectionChild & {
  standing: Standing;
  /** School days still to come that a leave already told covers. */
  toldAhead: number;
  /** The worst warning the family has had about this rule as it stands, and its day in India; null when none. */
  warned: { band: "close" | "below"; on: string } | null;
  /** With no such warning, the latest the family had before the rule last changed (audit F-050); null when none. */
  warnedBeforeChange: { band: "close" | "below"; on: string } | null;
  /** Close or below, and not yet warned at this band or a worse one. */
  needsWarning: boolean;
};

export type SectionRule = AttendanceRule & {
  className: string;
  /**
   * Every child placed in the Section (once the rule's day has passed, those of them placed in the Class
   * on that day), the ones needing care first: below, then close, then the rest by name.
   */
  children: ChildUnderRule[];
  counts: Record<Band, number>;
};

const isKind = (value: string): value is RuleKind => value === "board" || value === "school";
const BAND_ORDER: Record<Band, number> = { below: 0, close: 1, early: 2, met: 3 };
const isWarnBand = (band: string): band is "close" | "below" => band === "close" || band === "below";

/** A timestamp's day in India: "2026-12-03". */
export function dayInIndia(iso: string): string {
  return new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** A rule as the screens use it, its day the school year's last when it names none; null for a kind Rahat does not know. */
export function ruleOf(r: SectionRuleRow, sessionEnds: string): AttendanceRule | null {
  if (!isKind(r.set_by)) return null;
  return {
    id: r.id,
    setBy: r.set_by,
    minPercent: r.min_percent,
    countedUntil: r.counted_until ?? sessionEnds,
    closeDays: r.close_days,
    source: r.source,
  };
}

/**
 * The Section's rules with each child's standing. `open` says whether the
 * school is open on a day for the Section's Class; `markedToday` holds the
 * children with a mark today, in any Section.
 */
export function sectionRules(input: {
  className: string;
  sessionStarts: string;
  sessionEnds: string;
  rules: readonly SectionRuleRow[];
  counts: ReadonlyMap<string, readonly RuleCountRow[]>;
  children: readonly SectionChild[];
  open: (day: string) => boolean;
  markedToday: ReadonlySet<string>;
  leaves: readonly LeaveRow[];
  warnings: readonly WarningRow[];
  today: string;
}): SectionRule[] {
  const { today } = input;
  const inYear = (day: string) => day >= input.sessionStarts && input.open(day);
  const leavesOf = new Map<string, LeaveRow[]>();
  for (const l of input.leaves) {
    if (l.withdrawn_at !== null) continue;
    leavesOf.set(l.student_id, [...(leavesOf.get(l.student_id) ?? []), l]);
  }

  return input.rules
    .filter((r) => isKind(r.set_by))
    .sort((a, b) => (a.set_by === b.set_by ? 0 : a.set_by === "board" ? -1 : 1))
    .map((r) => {
      const rule = ruleOf(r, input.sessionEnds)!;
      const countOf = new Map((input.counts.get(r.id) ?? []).map((c) => [c.student_id, c] as const));
      // Once the rule's day has passed, the counts are of the children placed in the Class on that day
      // (attendance_rule_counts()), kept for the children in this Section today: a child who moved
      // Section after it is counted here, and a child who joined the Class after it is not counted.
      const final = today > rule.countedUntil;
      const counted = final ? input.children.filter((child) => countOf.has(child.studentId)) : input.children;
      const children = counted.map((child): ChildUnderRule => {
        const c = countOf.get(child.studentId);
        const marked = input.markedToday.has(child.studentId);
        const first = marked ? addDays(today, 1) : today;
        const away = leavesOf.get(child.studentId) ?? [];
        const told = (day: string) => day >= first && away.some((l) => l.starts_on <= day && day <= l.ends_on);
        const toCome = schoolDaysToCome(inYear, today, rule.countedUntil, marked);
        const toldAhead = schoolDaysToCome((day) => inYear(day) && told(day), today, rule.countedUntil, marked);
        const standing = standingOf(
          { present: c?.present ?? 0, absent: c?.absent ?? 0, approvedLeave: c?.approved_leave ?? 0, medicalLeave: c?.medical_leave ?? 0 },
          rule,
          today,
          toCome,
          toldAhead,
        );
        const kept = input.warnings.filter((w) => w.rule_id === r.id && w.student_id === child.studentId && isWarnBand(w.band));
        const given = kept.filter((w) => !w.before_change);
        const worse = (w: WarningRow, m: WarningRow) => (w.band === "below" && m.band !== "below") || (w.band === m.band && w.sent_at > m.sent_at);
        const worst = given.reduce<WarningRow | null>((m, w) => (m === null || worse(w, m) ? w : m), null);
        const warned = worst && isWarnBand(worst.band) ? { band: worst.band, on: dayInIndia(worst.sent_at) } : null;
        const latest = kept.filter((w) => w.before_change).reduce<WarningRow | null>((m, w) => (m === null || w.sent_at > m.sent_at ? w : m), null);
        const warnedBeforeChange = warned === null && latest && isWarnBand(latest.band) ? { band: latest.band, on: dayInIndia(latest.sent_at) } : null;
        const needsWarning =
          (standing.band === "close" || standing.band === "below") && (warned === null || (standing.band === "below" && warned.band === "close"));
        return { ...child, standing, toldAhead, warned, warnedBeforeChange, needsWarning };
      });
      children.sort(
        (a, b) =>
          BAND_ORDER[a.standing.band] - BAND_ORDER[b.standing.band] ||
          (a.standing.canMiss ?? 0) - (b.standing.canMiss ?? 0) ||
          a.name.localeCompare(b.name, "en"),
      );
      const counts: Record<Band, number> = { below: 0, close: 0, early: 0, met: 0 };
      for (const c of children) counts[c.standing.band] += 1;
      return { ...rule, className: input.className, children, counts };
    });
}
