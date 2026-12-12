/**
 * The school's rulebook as the School rules page shows it (audit F-045;
 * docs/adapting-plan.md, "The school's rulebook"): the lines the person may
 * read, under the plan's own headings and in the plan's own order, so a rule
 * sits where the heads read it in the week-two plan; and, for the admin, who
 * each line is for, the words as agreed beside a correction, and the lines
 * taken out.
 *
 * Which lines a person reads is the database's answer (school_rulebook's read
 * rule, rulebook_line_is_mine(), migration 20261209030000): the page shows
 * what the read returns and decides nothing about it. What the admin may
 * choose a line to be for is the list school_who_for() makes, worked out
 * here from the rows the admin reads (whoForFromRows), and compared with it
 * on a real database (lib/adapting/apply-db.integration.test.ts).
 *
 * Pure: no Supabase, no React.
 */

import { PLACES } from "@/lib/adapting/night";
import { HEADINGS, SETTINGS } from "@/lib/adapting/plan";
import type { WhoFor } from "@/lib/adapting/who-for";
import { todayInIndia } from "@/lib/attendance/register";
import { dayInWords } from "@/lib/school/dates";
import { RULEBOOK_MAX, RULEBOOK_WORDS as W } from "./words";

/** A line of school_rulebook as the page reads it. */
export type RulebookRow = {
  id: string;
  place: string;
  words: string;
  applied_words: string;
  for_kind: string | null;
  for_code: string | null;
  changed_at: string | null;
  removed_at: string | null;
};

/** Who a line is for, as the admin's choice names it: everyone, a kind of account by its id, or a responsibility by its code. */
export type RuleFor = "everyone" | `kind:${string}` | `code:${string}`;

export type RuleLineView = {
  id: string;
  words: string;
  /** The words as the heads agreed them, when the admin has corrected them since; else null. */
  applied: string | null;
  forWho: RuleFor;
  /** "For: Office." for the admin; null for anyone else, who reads only the lines for them. */
  forLine: string | null;
  /** Who it is for in words ("Office", a retired kind's own name too) for the admin; null for anyone else. */
  forName: string | null;
  /** "Taken out on 9 December 2026. Only you see it." for a line the admin took out; else null. */
  takenOut: string | null;
};

export type RulebookView = { heading: string; lines: RuleLineView[] }[];

/** A line's who-it-is-for as the admin's choice names it. */
export const ruleForOf = (row: Pick<RulebookRow, "for_kind" | "for_code">): RuleFor =>
  row.for_kind ? `kind:${row.for_kind}` : row.for_code ? `code:${row.for_code}` : "everyone";

/** The heading a line sits under: its place's heading in the plan, the settings together, how the school does things last. */
export const headingOfPlace = (place: string): string => (place === "procedure" ? W.procedures : (HEADINGS[place] ?? SETTINGS));

const ORDER = new Map(Object.keys(PLACES).map((place, i) => [place, i]));
/** The plan's order of places: Rahat's places in turn, a place the plan no longer knows after them, how the school does things last. */
const rank = (place: string) => (place === "procedure" ? Number.MAX_SAFE_INTEGER : (ORDER.get(place) ?? Number.MAX_SAFE_INTEGER - 1));

/** What the admin may choose a line to be for: everyone first, then the school's kinds in use, then the responsibilities, each by name. */
export function ruleForChoices(whoFor: WhoFor): { value: RuleFor; label: string }[] {
  return [
    { value: "everyone", label: W.everyone },
    ...whoFor.kinds.map((k) => ({ value: `kind:${k.id}` as RuleFor, label: k.name })),
    ...whoFor.responsibilities.map((r) => ({ value: `code:${r.code}` as RuleFor, label: r.name })),
  ];
}

/** A kind of staff account as the admin reads it from staff_kinds. */
export type KindRow = { id: string; name: string; status: string };
/** A responsibility's word as the admin reads it from vocab: Rahat's (no school) or the school's own. */
export type ResponsibilityRow = { code: string; label: string; sort_order: number | null; archived_at: string | null; school_id: string | null };

/**
 * The list school_who_for() makes, from the rows the admin reads: the
 * school's kinds in use by name; the responsibilities, the school's own word
 * winning over Rahat's for the same code, one the school stopped using left
 * out, in their order and then by name.
 */
export function whoForFromRows(kinds: readonly KindRow[], vocab: readonly ResponsibilityRow[], schoolId: string): WhoFor {
  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const inUse = kinds.filter((k) => k.status === "active").sort((a, b) => byName(a.name, b.name) || byName(a.id, b.id));
  const word = new Map<string, ResponsibilityRow>();
  for (const v of vocab) {
    if (v.school_id !== null && v.school_id !== schoolId) continue;
    const had = word.get(v.code);
    if (!had || (had.school_id === null && v.school_id !== null)) word.set(v.code, v);
  }
  const responsibilities = [...word.values()]
    .filter((v) => v.archived_at === null)
    .sort(
      (a, b) =>
        (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) ||
        byName(a.label, b.label) ||
        byName(a.code, b.code),
    );
  return { kinds: inUse.map((k) => ({ id: k.id, name: k.name })), responsibilities: responsibilities.map((r) => ({ code: r.code, name: r.label })) };
}

/**
 * The rulebook as the page shows it, from the lines the person's read
 * returned. For the admin (`whoFor` given), each line says who it is for, a
 * corrected line keeps the words as agreed beside it, and a line taken out
 * says so; anyone else reads only the lines in use, as their read returns
 * them. Lines keep the order they were added in under each heading.
 */
export function rulebookView(rows: readonly RulebookRow[], admin: { whoFor: WhoFor; kindNames: ReadonlyMap<string, string> } | null): RulebookView {
  const groups = new Map<string, { rank: number; lines: RuleLineView[] }>();
  for (const row of rows) {
    if (!admin && row.removed_at !== null) continue;
    const heading = headingOfPlace(row.place);
    const group = groups.get(heading) ?? { rank: rank(row.place), lines: [] };
    group.rank = Math.min(group.rank, rank(row.place));
    const forWho = ruleForOf(row);
    group.lines.push({
      id: row.id,
      words: row.words,
      applied: admin && row.words !== row.applied_words ? row.applied_words : null,
      forWho,
      forLine: admin ? W.forLine(whoLabel(forWho, admin)) : null,
      forName: admin ? whoLabel(forWho, admin) : null,
      takenOut: admin && row.removed_at !== null ? W.takenOutLine(dayInWords(todayInIndia(new Date(row.removed_at))) ?? row.removed_at) : null,
    });
    groups.set(heading, group);
  }
  return [...groups.entries()].sort((a, b) => a[1].rank - b[1].rank).map(([heading, g]) => ({ heading, lines: g.lines }));
}

/** Who a line is for, by name: a kind retired since is still named by its own name; a responsibility the school stopped using, or anything else unknown, is said to be so. */
function whoLabel(forWho: RuleFor, admin: { whoFor: WhoFor; kindNames: ReadonlyMap<string, string> }): string {
  if (forWho === "everyone") return W.everyone;
  if (forWho.startsWith("kind:")) return admin.kindNames.get(forWho.slice(5)) ?? W.unknownWho;
  return admin.whoFor.responsibilities.find((r) => r.code === forWho.slice(5))?.name ?? W.unknownWho;
}

/** A corrected line's words, checked as the database checks them (school_rulebook_words_check): trimmed, 1 to 2,000 characters. */
export function checkRuleWords(words: unknown): { ok: true; words: string } | { ok: false; error: string } {
  if (typeof words !== "string" || words.trim() === "") return { ok: false, error: W.errors.empty };
  const trimmed = words.trim();
  if (trimmed.length > RULEBOOK_MAX) return { ok: false, error: W.errors.tooLong };
  return { ok: true, words: trimmed };
}
