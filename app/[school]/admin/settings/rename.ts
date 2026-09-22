/**
 * Renaming a school's Classes when it changes its word for Class, so a school
 * that switches from Class to Grade can have "Class IV" become "Grade IV" in
 * the same save (the Settings page, and saveClassWord in
 * app/actions/setup-settings.ts).
 *
 * Only a name that is exactly the old word, one space and the rest is renamed,
 * and the rest is kept as it is: "Class IV" becomes "Grade IV", while
 * "Nursery", "Classic Montessori" or a lone "Class" are left alone. Names are
 * stored cleaned (trimmed, single spaces: lib/school/validate.ts), so a plain
 * prefix test is enough.
 *
 * Pure, so the page's preview and the action agree, and both are tested here.
 */

import type { ClassWord } from "@/lib/settings/registry";

export type ClassRename = {
  id: string;
  /** The Class's name now: "Class IV". */
  from: string;
  /** Its name after the change: "Grade IV". */
  to: string;
};

/** The Classes whose names start with the old word, in the order given, and their new names. */
export function classRenames(
  classes: readonly { id: string; name: string }[],
  from: ClassWord,
  to: ClassWord,
): ClassRename[] {
  if (from === to) return [];
  const prefix = `${from} `;
  return classes
    .filter((c) => c.name.startsWith(prefix) && c.name.length > prefix.length)
    .map((c) => ({ id: c.id, from: c.name, to: `${to} ${c.name.slice(prefix.length)}` }));
}

export type RenameProblem = { kind: "taken" | "too_long"; rename: ClassRename } | null;

/**
 * Why the renames cannot all be made, checked before anything is written so a
 * save is never left half-done: a new name that another Class already has
 * (the database compares names without regard to case), or one longer than a
 * Class's name may be (`maxLength`, "Standard" being longer than "Class").
 *
 * A new name cannot clash with a name that is itself being renamed: new names
 * start with the new word and old ones with the old word. So only the Classes
 * that keep their names, and the new names among themselves, are compared.
 */
export function renameProblem(
  classes: readonly { id: string; name: string }[],
  renames: readonly ClassRename[],
  maxLength: number,
): RenameProblem {
  const renamed = new Set(renames.map((r) => r.id));
  const taken = new Set(classes.filter((c) => !renamed.has(c.id)).map((c) => c.name.toLowerCase()));
  for (const r of renames) {
    if (r.to.length > maxLength) return { kind: "too_long", rename: r };
    const key = r.to.toLowerCase();
    if (taken.has(key)) return { kind: "taken", rename: r };
    taken.add(key);
  }
  return null;
}
