/**
 * The school's attendance rules this school year, for the principal and the
 * admin (docs/attendance-rules.md, "What the principal and the admin see";
 * the plan agreed with the owner's answers of 22 November 2026): each Class
 * with a rule, each of its rules, and under each rule every Section's
 * children by the one counting rule, so the home page's tile and the list
 * behind it say what the Class teacher's Your Class says.
 *
 * Each rule is counted Section by Section with sectionRules(), one rule at a
 * time and with the children attendance_rule_counts() gave for that Section:
 * a rule still running counts the children placed today, and a rule whose
 * day has passed counts those placed on that day, in the Section they were
 * in, so a child who moved since is still counted once, where the register
 * had them.
 *
 * Pure: no Supabase, no React.
 */
import { shownPercent, type Band } from "./count";
import { ruleOf, sectionRules, type ChildUnderRule, type LeaveRow, type RuleCountRow, type SectionRule, type SectionRuleRow, type WarningRow } from "./section";

/** An attendance rule of the school this year, with its Class. */
export type SchoolRuleRow = SectionRuleRow & { class_level_id: string };

/** One child's days under a rule, with the Section attendance_rule_counts() placed them in. */
export type SchoolCountRow = RuleCountRow & { section_id: string };

/** A Class of the school, in the school's order. */
export type SchoolClass = { id: string; name: string; sortOrder: number; boardExam: boolean };

/** A Section of the year whose register the person reads. */
export type SchoolSection = { id: string; classLevelId: string; label: string };

/** A child under a rule in one Section, and whether they are still placed in it today. */
export type ChildInSection = ChildUnderRule & {
  /**
   * Placed in the Section today. Always so while the rule runs; once its day has passed a child may have
   * moved Section or left the school since, and the letter is written only from where the child is.
   */
  hereToday: boolean;
};

/** One Section's children under a rule. */
export type RuleInSection = {
  sectionId: string;
  label: string;
  children: ChildInSection[];
  counts: Record<Band, number>;
};

/** The key of a child's place in a Section, as `placedToday` holds it. */
export const placeKey = (studentId: string, sectionId: string) => `${studentId}:${sectionId}`;

/** A rule of a Class across the Sections the person reads. */
export type RuleAcrossClass = Omit<SectionRule, "children"> & { sections: RuleInSection[] };

export type ClassUnderRules = {
  classLevelId: string;
  className: string;
  boardExam: boolean;
  /**
   * How many of the Class's Sections the person reads the register of. A rule
   * lists only the Sections with a child counted under it, so a Class whose
   * Sections the person doesn't read and a Class with no child counted yet
   * both list none; this tells them apart.
   */
  sectionsRead: number;
  /** How many Sections the Class has this school year, read or not: none tells a Class with no Section from one not read. */
  sectionsThisYear: number;
  rules: RuleAcrossClass[];
  /** Each child of the Class once, at the worst band any of its rules gives them. */
  counts: Record<Band, number>;
};

export type SchoolRules = {
  classes: ClassUnderRules[];
  /** Each child of the school once, at the worst band any rule gives them. */
  counts: Record<Band, number>;
};

const BAND_ORDER: Record<Band, number> = { below: 0, close: 1, early: 2, met: 3 };
const noCounts = (): Record<Band, number> => ({ below: 0, close: 0, early: 0, met: 0 });
const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "en-IN", { numeric: true });

/** The worst band each child has, counted once per child. */
function worstCounts(children: Iterable<ChildUnderRule>): Record<Band, number> {
  const worst = new Map<string, Band>();
  for (const c of children) {
    const was = worst.get(c.studentId);
    if (was === undefined || BAND_ORDER[c.standing.band] < BAND_ORDER[was]) worst.set(c.studentId, c.standing.band);
  }
  const counts = noCounts();
  for (const band of worst.values()) counts[band] += 1;
  return counts;
}

/**
 * The school's rules with each child's standing. `open` says whether the
 * school is open on a day for a Class; `markedToday` holds the children with
 * a mark today. A Class with no rule this year, and a Section the person
 * does not read, are left out; so is a Section with no child counted under a
 * rule.
 */
export function schoolRules(input: {
  sessionStarts: string;
  sessionEnds: string;
  classes: readonly SchoolClass[];
  sections: readonly SchoolSection[];
  /** How many Sections each Class has this school year, whether the person reads them or not; a Class not here has none. */
  sectionsPerClass: ReadonlyMap<string, number>;
  rules: readonly SchoolRuleRow[];
  counts: ReadonlyMap<string, readonly SchoolCountRow[]>;
  names: ReadonlyMap<string, string>;
  open: (classLevelId: string, day: string) => boolean;
  markedToday: ReadonlySet<string>;
  /** The children placed in each Section today, by placeKey(). */
  placedToday: ReadonlySet<string>;
  leaves: readonly LeaveRow[];
  warnings: readonly WarningRow[];
  today: string;
}): SchoolRules {
  const classes = [...input.classes]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "en-IN", { numeric: true }))
    .flatMap((klass): ClassUnderRules[] => {
      const rows = input.rules.filter((r) => r.class_level_id === klass.id);
      if (rows.length === 0) return [];
      const sections = input.sections.filter((s) => s.classLevelId === klass.id).sort(byLabel);
      const rules = rows
        .map((row): RuleAcrossClass | null => {
          const inSections = sections.flatMap((section): { section: SchoolSection; rule: SectionRule }[] => {
            const counted = (input.counts.get(row.id) ?? []).filter((c) => c.section_id === section.id);
            if (counted.length === 0) return [];
            const [rule] = sectionRules({
              className: klass.name,
              sessionStarts: input.sessionStarts,
              sessionEnds: input.sessionEnds,
              rules: [row],
              counts: new Map([[row.id, counted]]),
              children: counted.map((c) => ({ studentId: c.student_id, name: input.names.get(c.student_id) ?? "" })),
              open: (day) => input.open(klass.id, day),
              markedToday: input.markedToday,
              leaves: input.leaves,
              warnings: input.warnings,
              today: input.today,
            });
            return rule ? [{ section, rule }] : [];
          });
          // A rule of a kind Rahat does not know is left out, as sectionRules() leaves it out.
          const rule = ruleOf(row, input.sessionEnds);
          if (!rule) return null;
          const counts = noCounts();
          for (const { rule: r } of inSections) for (const band of Object.keys(counts) as Band[]) counts[band] += r.counts[band];
          return {
            ...rule,
            className: klass.name,
            counts,
            sections: inSections.map(({ section, rule: r }) => ({
              sectionId: section.id,
              label: section.label,
              children: r.children.map((c) => ({ ...c, hereToday: input.placedToday.has(placeKey(c.studentId, section.id)) })),
              counts: r.counts,
            })),
          };
        })
        .filter((r): r is RuleAcrossClass => r !== null)
        .sort((a, b) => (a.setBy === b.setBy ? 0 : a.setBy === "board" ? -1 : 1));
      if (rules.length === 0) return [];
      return [
        {
          classLevelId: klass.id,
          className: klass.name,
          boardExam: klass.boardExam,
          sectionsRead: sections.length,
          sectionsThisYear: Math.max(input.sectionsPerClass.get(klass.id) ?? 0, sections.length),
          rules,
          counts: worstCounts(rules.flatMap((r) => r.sections.flatMap((s) => s.children))),
        },
      ];
    });
  return { classes, counts: worstCounts(classes.flatMap((k) => k.rules.flatMap((r) => r.sections.flatMap((s) => s.children)))) };
}

/** The home page's tile, as the reads give it: the school's counts and each Class's; or a count that failed. */
export type RulesTile = { counts: Record<Band, number>; classes: { name: string; counts: Record<Band, number> }[] } | { failed: true };

export const SCHOOL_RULE_WORDS = {
  tabTitle: "Attendance rules — Rahat",
  heading: "Attendance rules",
  intro:
    "Each Class's attendance rules this school year and, Section by Section, the children below the line or close to it. Counted from the register: every day away counts as away, leave included.",
  none: "No Class has an attendance rule this school year.",
  noneAdminBefore: "Set one in",
  noneAdmin: "School set-up",
  noneAdminAfter: ", under Attendance.",
  noSession: "The school has no current school year set, so there are no attendance rules to show.",
  source: (source: string) => `From ${source}.`,
  boardExam: "Sits the Board exams.",
  noSection: "No child is counted under it in a Section whose register you read.",
  movedSince: (label: string, until: string) => `No longer in ${label}: moved Section or left the school after ${until}.`,
  // button-words-allow: the name Harsh gave the page it opens (3 November 2026), kept whole as a Section's card says it
  term: "Attendance this term",
  termLabel: (label: string) => `Attendance this term for ${label}`,
  tile: {
    label: "Attendance rules",
    below: (n: number) => `${n} below`,
    close: (n: number) => (n === 0 ? "None close to the line" : n === 1 ? "1 close to the line" : `${n} close to the line`),
    klass: (name: string, below: number, close: number) =>
      `${name}: ${[below > 0 ? `${below} below` : null, close > 0 ? `${close} close` : null].filter(Boolean).join(", ")}`,
    allMeet: "No child is below the line or close to it so far.",
    tooEarly: "Too few days are marked to say yet.",
    noChildren: "No child is counted under them yet.",
    failed: "Couldn't count the children under the attendance rules. Reload the page to try again.",
    see: "See list",
  },
  /** The line on a Section's "Attendance this term". */
  termPage: {
    heading: "Attendance rules",
    note: "Counted over the school year up to each rule's day, not over this term.",
    failed: "Couldn't read the Class's attendance rules for this Section. Reload the page to try again.",
    all: "All Classes",
    /** Beside a child's name in the term's table: the band and the year's figure. */
    tag: (band: string, percent: number) => `${band}, ${shownPercent(percent)} this school year`,
  },
};

export type RulesTileWords = { label: string; count: string | null; line: string; details: string[]; failed: boolean };

/** What the tile says: how many children are below a line, large, how many close under it, and each Class that has either. */
export function rulesTileWords(tile: RulesTile): RulesTileWords {
  const w = SCHOOL_RULE_WORDS.tile;
  if ("failed" in tile) return { label: w.label, count: null, line: w.failed, details: [], failed: true };
  const { below, close, met, early } = tile.counts;
  const details = tile.classes.filter((k) => k.counts.below + k.counts.close > 0).map((k) => w.klass(k.name, k.counts.below, k.counts.close));
  if (below > 0) return { label: w.label, count: w.below(below), line: w.close(close), details, failed: false };
  if (close > 0) return { label: w.label, count: null, line: w.close(close), details, failed: false };
  const line = met > 0 ? w.allMeet : early > 0 ? w.tooEarly : w.noChildren;
  return { label: w.label, count: null, line, details: [], failed: false };
}
