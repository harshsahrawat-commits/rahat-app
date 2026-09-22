/**
 * The rules behind the Subjects pages of School set-up, kept pure (no
 * Supabase, no React) so the pages, the actions in app/actions/setup-subjects.ts
 * and the tests all use the same ones: reading a typed list of subjects,
 * choosing which session a page shows, spelling choice names, and working out
 * the fewest changes that turn one Class's subjects into another set.
 *
 * WHY A ROW KEEPS ITS IDENTITY. Step 4 of the school rebuild hangs teaching
 * groups on each row of class_subjects ("Mathematics for 4-A" comes from
 * "Class IV studies Mathematics"). So a save never deletes and re-adds a row
 * for a subject that is still taught: it changes that row in place, and only
 * a subject set to Not taught loses its row.
 */

import { istToday } from "@/lib/dates";
import { cleanName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

/** How a subject is taught in a Class: to every child, or chosen by each child. */
export type TaughtTo = "whole_section" | "by_choice";
export const TAUGHT_TO: readonly TaughtTo[] = ["whole_section", "by_choice"];

export function isTaughtTo(value: unknown): value is TaughtTo {
  return (TAUGHT_TO as readonly unknown[]).includes(value);
}

/** A row of class_subjects, as the pages and actions read it. */
export type TaughtRow = {
  id: string;
  class_level_id: string;
  subject_id: string;
  taught_to: string;
  choice_block: string | null;
};

/** Names in the order a person reads a list: alphabetical, ignoring case. */
export function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

// ─── a typed list of subjects ────────────────────────────────────────────────

/** More than this in one go is a pasted document, not a list of subjects. */
export const MAX_SUBJECTS_AT_ONCE = 100;

export type SubjectListParse =
  | { ok: true; names: string[] }
  | { ok: false; reason: "empty" | "too_many" }
  | { ok: false; reason: "too_long"; name: string };

/**
 * The subjects in what the admin typed: one per line or separated by commas,
 * each cleaned as the database stores names. A name typed twice (whatever its
 * case) is kept once, with its first spelling.
 */
export function parseSubjectList(raw: unknown): SubjectListParse {
  const text = String(raw ?? "");
  // Checked before splitting, so a huge paste is refused without work.
  if (text.length > MAX_SUBJECTS_AT_ONCE * (FIELD_LIMITS.subjectName + 2)) return { ok: false, reason: "too_many" };
  const names: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\r\n,]+/)) {
    const name = cleanName(part);
    if (!name) continue;
    if (tooLong(name, FIELD_LIMITS.subjectName)) return { ok: false, reason: "too_long", name };
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  if (names.length === 0) return { ok: false, reason: "empty" };
  if (names.length > MAX_SUBJECTS_AT_ONCE) return { ok: false, reason: "too_many" };
  return { ok: true, names };
}

export type SortedNames = { toAdd: string[]; alreadyListed: string[]; noLongerOffered: string[] };

/**
 * Splits typed names into those to add and those the school already has,
 * offered or not, matched as the database matches them (ignoring case). The
 * existing ones are reported in the school's stored spelling.
 */
export function sortNewSubjects(
  names: readonly string[],
  existing: readonly { name: string; archived_at: string | null }[],
): SortedNames {
  const known = new Map(existing.map((s) => [s.name.toLowerCase(), s] as const));
  const out: SortedNames = { toAdd: [], alreadyListed: [], noLongerOffered: [] };
  for (const name of names) {
    const twin = known.get(name.toLowerCase());
    if (!twin) out.toAdd.push(name);
    else if (twin.archived_at) out.noLongerOffered.push(twin.name);
    else out.alreadyListed.push(twin.name);
  }
  return out;
}

/** Today in India, as a calendar day ("2026-09-22"). Rahat's schools are in India. */
export function todayInIndia(now: Date = new Date()): string {
  const { year, month, day } = istToday(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** A session that has not ended yet: the current one, or one still to come. */
export function sessionNotEnded(endsOn: string, today: string): boolean {
  return endsOn >= today;
}

// ─── what is taught, in words ────────────────────────────────────────────────

/** The Classes a subject is taught in, counted per session. */
export function classCountsBySession(rows: readonly (TaughtRow & { session_id: string })[], subjectId: string): Map<string, number> {
  const classes = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.subject_id !== subjectId) continue;
    const set = classes.get(r.session_id) ?? new Set<string>();
    set.add(r.class_level_id);
    classes.set(r.session_id, set);
  }
  return new Map([...classes].map(([session, set]) => [session, set.size]));
}

export type ClassSubjectsSummary = {
  /** Subjects every child of the Class studies, by name. */
  whole: string[];
  /** Each named choice and the subjects a child chooses from, by name. */
  choices: { name: string; subjects: string[] }[];
};

/** One Class's rows as the Subjects page lists them. */
export function summariseClassSubjects(
  rows: readonly TaughtRow[],
  subjectName: (id: string) => string | undefined,
): ClassSubjectsSummary {
  const whole: string[] = [];
  const choices = new Map<string, { name: string; subjects: string[] }>();
  for (const r of rows) {
    const name = subjectName(r.subject_id);
    if (!name) continue;
    if (r.taught_to === "by_choice" && r.choice_block) {
      const key = r.choice_block.toLowerCase();
      const choice = choices.get(key) ?? { name: r.choice_block, subjects: [] };
      choice.subjects.push(name);
      choices.set(key, choice);
    } else {
      whole.push(name);
    }
  }
  const alpha = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
  return {
    whole: whole.sort(alpha),
    choices: [...choices.values()]
      .map((c) => ({ name: c.name, subjects: c.subjects.sort(alpha) }))
      .sort((a, b) => alpha(a.name, b.name)),
  };
}

// ─── choice names ────────────────────────────────────────────────────────────

/**
 * Spells choice names the way the Class already does: "second language" typed
 * beside a stored "Second language" becomes "Second language", so the two
 * subjects are options of one choice. A name new to the Class takes the
 * spelling it is first given.
 */
export function choiceSpeller(existing: readonly (string | null)[]): (name: string) => string {
  const spelled = new Map<string, string>();
  for (const e of existing) if (e && !spelled.has(e.toLowerCase())) spelled.set(e.toLowerCase(), e);
  return (name) => {
    const key = name.toLowerCase();
    if (!spelled.has(key)) spelled.set(key, name);
    return spelled.get(key)!;
  };
}

// ─── the fewest changes ──────────────────────────────────────────────────────

/** How one subject should be taught in the Class; null: not taught. */
export type Wanted = { subjectId: string; taughtTo: TaughtTo | null; choiceBlock: string | null };

export type TaughtChange =
  | { kind: "insert"; subjectId: string; taughtTo: TaughtTo; choiceBlock: string | null }
  | { kind: "update"; id: string; subjectId: string; taughtTo: TaughtTo; choiceBlock: string | null }
  | { kind: "delete"; id: string; subjectId: string };

/**
 * The changes that make a Class's rows match `wanted`, touching ONLY the
 * subjects named in `wanted`: a row for any other subject is left alone, so a
 * page that did not show a subject can never remove it. A subject still
 * taught keeps its row (updated in place if the way it is taught changed).
 */
export function planTaughtChanges(existing: readonly TaughtRow[], wanted: readonly Wanted[]): TaughtChange[] {
  const rowFor = new Map(existing.map((r) => [r.subject_id, r] as const));
  const changes: TaughtChange[] = [];
  for (const w of wanted) {
    const row = rowFor.get(w.subjectId);
    const choiceBlock = w.taughtTo === "by_choice" ? w.choiceBlock : null;
    if (w.taughtTo === null) {
      if (row) changes.push({ kind: "delete", id: row.id, subjectId: w.subjectId });
    } else if (!row) {
      changes.push({ kind: "insert", subjectId: w.subjectId, taughtTo: w.taughtTo, choiceBlock });
    } else if (row.taught_to !== w.taughtTo || (row.choice_block ?? null) !== choiceBlock) {
      changes.push({ kind: "update", id: row.id, subjectId: w.subjectId, taughtTo: w.taughtTo, choiceBlock });
    }
  }
  return changes;
}

/**
 * The changes that give a target Class exactly the source Class's subjects:
 * every subject the source has, taught the same way, and none that it lacks.
 * Subjects both have keep the target's rows.
 */
export function planCopy(source: readonly TaughtRow[], target: readonly TaughtRow[]): TaughtChange[] {
  const inSource = new Set(source.map((r) => r.subject_id));
  const wanted: Wanted[] = [
    ...source.map((r) => ({
      subjectId: r.subject_id,
      taughtTo: isTaughtTo(r.taught_to) ? r.taught_to : "whole_section",
      choiceBlock: r.choice_block,
    })),
    ...target.filter((r) => !inSource.has(r.subject_id)).map((r) => ({ subjectId: r.subject_id, taughtTo: null, choiceBlock: null })),
  ];
  return planTaughtChanges(target, wanted);
}
