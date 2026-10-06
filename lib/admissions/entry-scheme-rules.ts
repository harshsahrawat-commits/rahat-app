/**
 * The entry-level scheme's rules (docs/admissions.md, step 13), plain enough
 * for the set-up page in the browser and for the server alike: Delhi's
 * eleven steps, how a Class's seats divide, the points a scheme gives, and
 * what is still missing before it can be published. The database checks the
 * same again (migration 20261006180000); these come first so a refusal
 * arrives in plain words and the page can say what is missing.
 */

/** Delhi's eleven steps, in order (circular of 22 November 2025, paragraph 2), with its dates for 2026-27 as a guide. */
export const STEPS = [
  { code: "criteria_uploaded", window: false, delhi2026: "2025-11-28" },
  { code: "forms_open", window: false, delhi2026: "2025-12-04" },
  { code: "forms_close", window: false, delhi2026: "2025-12-27" },
  { code: "applicants_uploaded", window: false, delhi2026: "2026-01-09" },
  { code: "points_uploaded", window: false, delhi2026: "2026-01-16" },
  { code: "first_list", window: false, delhi2026: "2026-01-23" },
  { code: "first_queries", window: true, delhi2026: "2026-01-24", delhi2026Until: "2026-02-03" },
  { code: "second_list", window: false, delhi2026: "2026-02-09" },
  { code: "second_queries", window: true, delhi2026: "2026-02-10", delhi2026Until: "2026-02-16" },
  { code: "later_list", window: false, delhi2026: "2026-03-05" },
  { code: "closing", window: false, delhi2026: "2026-03-19" },
] as const;
export type StepCode = (typeof STEPS)[number]["code"];
export const STEP_CODES: readonly StepCode[] = STEPS.map((s) => s.code);
/** The steps a parent needs: forms open and close, the first list, and closing. */
export const REQUIRED_STEPS: readonly StepCode[] = ["forms_open", "forms_close", "first_list", "closing"];

export type StepDate = { step: StepCode; startsOn: string; endsOn: string | null };

/** At least a quarter of a Class's seats go to the Directorate's own lottery (circular, paragraph 4). */
export function lotterySeats(seats: number): number {
  return Math.ceil(seats / 4);
}
/** The seats the school fills itself, by points. */
export function openSeats(seats: number): number {
  return seats - lotterySeats(seats);
}

// ─── set-aside seats (step 13b) ─────────────────────────────────────────────

/**
 * The groups a Class may keep seats for (migration 20261006200000): one group
 * per child, chosen by the parent among those the child qualifies for; the
 * management quota is seats only, filled by the office with "Admit a child".
 */
export const GROUP_KINDS = ["sibling", "alumni", "staff_child", "management"] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];
export type Fill = "points" | "lottery";
export type SeatGroup = { kind: GroupKind; seats: number; fill: Fill | "discretion" };
export type ClassSeats = { classLevelId: string; seats: number; generalFill: Fill; groups: SeatGroup[] };

/** The general seats: the open seats the groups leave. */
export function generalSeats(seats: number, groups: readonly { seats: number }[]): number {
  return openSeats(seats) - groups.reduce((sum, g) => sum + g.seats, 0);
}

export type GroupsProblem = "groupSeats" | "groupFill" | "groupsExceed";

/** What is wrong with a Class's set-aside seats, or null, as the database would refuse them. */
export function groupsProblem(seats: number, groups: readonly SeatGroup[]): GroupsProblem | null {
  for (const g of groups) {
    if (!Number.isInteger(g.seats) || g.seats < 1 || g.seats > MAX_SEATS) return "groupSeats";
    if ((g.kind === "management") !== (g.fill === "discretion")) return "groupFill";
  }
  if (new Set(groups.map((g) => g.kind)).size !== groups.length) return "groupFill";
  if (generalSeats(seats, groups) < 0) return "groupsExceed";
  return null;
}

/** Whether some of the scheme's seats are filled by points, so it needs criteria. */
export function fillsByPoints(classes: readonly { generalFill: Fill; groups: readonly SeatGroup[] }[]): boolean {
  return classes.some((c) => c.generalFill === "points" || c.groups.some((g) => g.fill === "points"));
}

/** Entry level is below six: Nursery, KG and Class I (standard levels up to 1). */
export const isEntryLevel = (standardLevel: number | null) => standardLevel !== null && standardLevel <= 1;

export const MAX_BANDS = 8;
export const MAX_POINTS = 1000;
export const MAX_SEATS = 999;

/** A criterion from Rahat's checked list (entry_criterion_kinds). */
export type CriterionKind = {
  code: string;
  label: string;
  hint: string;
  answer: "yes" | "bands" | "choice";
  choices: { code: string; label: string }[] | null;
  minorityOnly: boolean;
};

export type Band = { label: string; points: number; localities: string[] };
/** A criterion the school chose, with its points, as the page edits it and the database stores it. */
export type CriterionDraft =
  | { kind: string; answer: "yes"; points: number; community?: string }
  | { kind: string; answer: "choice"; choices: Record<string, number> }
  | { kind: string; answer: "bands"; bands: Band[] };

/** The most points a criterion can give a child. */
export function criterionMax(c: CriterionDraft): number {
  if (c.answer === "yes") return c.points;
  if (c.answer === "choice") return Math.max(0, ...Object.values(c.choices));
  return Math.max(0, ...c.bands.map((b) => b.points));
}

/** The most points a child can earn under the scheme: what parents compare with 100. */
export function totalPoints(criteria: readonly CriterionDraft[]): number {
  return criteria.reduce((sum, c) => sum + criterionMax(c), 0);
}

/** Localities typed one per line: trimmed, empties dropped, each once whatever its capitals. */
export function parseLocalities(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const name = line.trim().replace(/\s+/g, " ");
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

export const isPoints = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_POINTS;

export type CriteriaProblem = "points" | "bands" | "bandLabel" | "community" | "localityTwice" | "localityLong";

/** What is wrong with the chosen criteria, or null, as the database would refuse them. */
export function criteriaProblem(criteria: readonly CriterionDraft[]): CriteriaProblem | null {
  const localities = new Set<string>();
  for (const c of criteria) {
    if (c.answer === "yes") {
      if (!isPoints(c.points)) return "points";
      if (c.community !== undefined && (c.community.trim().length === 0 || c.community.trim().length > 60)) return "community";
    } else if (c.answer === "choice") {
      if (!Object.values(c.choices).every(isPoints)) return "points";
    } else {
      if (c.bands.length === 0 || c.bands.length > MAX_BANDS) return "bands";
      for (const b of c.bands) {
        if (!b.label.trim() || b.label.trim().length > 60) return "bandLabel";
        if (!isPoints(b.points)) return "points";
        for (const l of b.localities) {
          if (l.length > 80) return "localityLong";
          if (localities.has(l.toLowerCase())) return "localityTwice";
          localities.add(l.toLowerCase());
        }
      }
    }
  }
  return null;
}

/** Whether a step starts before the one before it ends, in Delhi's order (the database's check). */
export function stepsOutOfOrder(steps: readonly StepDate[]): boolean {
  const ordered = [...steps].sort((a, b) => STEP_CODES.indexOf(a.step) - STEP_CODES.indexOf(b.step));
  for (let i = 1; i < ordered.length; i++) {
    const before = ordered[i - 1]!;
    if (ordered[i]!.startsOn < (before.endsOn ?? before.startsOn)) return true;
  }
  return false;
}

export type Missing = "seats" | "criteria" | "localities" | "steps" | "order";

/** What a draft still lacks before it can be published, in the order the page asks for it. */
export function missingBeforePublishing(scheme: {
  classes: readonly { seats: number; generalFill: Fill; groups: readonly SeatGroup[] }[];
  criteria: readonly CriterionDraft[];
  steps: readonly StepDate[];
}): Missing[] {
  const missing: Missing[] = [];
  if (scheme.classes.length === 0) missing.push("seats");
  // Criteria are needed when some seats are filled by points (step 13b).
  if (scheme.criteria.length === 0 && (scheme.classes.length === 0 || fillsByPoints(scheme.classes))) missing.push("criteria");
  const distance = scheme.criteria.find((c) => c.answer === "bands");
  if (distance && distance.answer === "bands" && distance.bands.every((b) => b.localities.length === 0)) missing.push("localities");
  if (!REQUIRED_STEPS.every((code) => scheme.steps.some((s) => s.step === code))) missing.push("steps");
  if (stepsOutOfOrder(scheme.steps)) missing.push("order");
  return missing;
}
