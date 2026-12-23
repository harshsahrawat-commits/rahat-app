/**
 * What a change Rahat can propose is, for the card that shows it: its title,
 * the lines the card reads ("Call Aarav's mother", "A promise, due Friday,
 * 6 November 2026"), the fields Edit opens, and the shape an approved
 * version must have. One file per change beside this one, listed in
 * ./index.ts.
 *
 * Pure, so the card in the browser draws and checks an edit with the same
 * rule the server checks it with before carrying it out (./carry-out.ts
 * holds the server's half: carrying it out and undoing it).
 */

import type { z } from "zod";

/**
 * One field Edit opens on the card, read from and written to the proposal at
 * its key: a key of the proposal ("words"), or a path through a list in it
 * ("marks.2.status", the third child's mark on a register card).
 */
export type ChangeField = {
  key: string;
  label: string;
  /**
   * A choice is one of its options; a number is typed as digits and written
   * as a number; long text gets a box of several lines (a notice's words); a
   * check is a tick box, written as true when ticked (a notice's Urgent).
   */
  kind: "text" | "long" | "date" | "choice" | "number" | "check";
  /** An empty optional field is written as null. */
  optional?: boolean;
  /** A line under the field. */
  hint?: string;
  /** A choice's options, in the order shown. */
  options?: readonly { value: string; label: string }[];
};

export type ChangeSpec<P extends Record<string, unknown> = Record<string, unknown>> = {
  /** The name a card keeps (`rahat_cards.tool`) and the change step records. */
  tool: string;
  /** Its title on the card. */
  title: string;
  /** The shape a proposal and an approved version must have. */
  schema: z.ZodType<P>;
  /** What the card reads, a line each. */
  lines(p: P): string[];
  /** The fields Edit opens: the same on every card, or the proposal's own (one per child on a register card). */
  fields: readonly ChangeField[] | ((p: P) => readonly ChangeField[]);
  /**
   * Approve in the change's own words, when plain "Approve" would hide what
   * the tap does ("Send to 5 families now" on a notice, #622), with the line
   * said before the tap when it cannot be undone. The card's other words
   * stay its own.
   */
  approve?: { label(p: P): string; cannotUndo: string };
  /**
   * What the card says once Undo has run, when "back as it was" would not be
   * true: an admission taken back keeps its trace, and the emails that went
   * cannot be called back (#575).
   */
  undone?: string;
  /**
   * Why Approve can't go yet, in the card's words, or null when it can: a
   * reply Rahat drafted around a blank waits for the person to fill it in
   * ("Fill in [which chapters] before you send it.", #727). The card holds
   * Approve back while this says so, and the change's own carry-out refuses
   * it too.
   */
  ready?(p: P): string | null;
  /**
   * For a change that deletes: what the box before Approve names
   * (components/app/ConfirmDelete.tsx), or null when this version deletes
   * nothing. Every "remove_" change has it (lib/delete-confirm-lint.test.ts).
   */
  deletes?(p: P): { what: string; note?: string; verb?: "remove" } | null;
};

/** A change of any proposal, as the list of them holds it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyChangeSpec = ChangeSpec<any>;

/** The fields Edit opens on this proposal; none when the proposal is not one the change knows. */
export function fieldsOf(spec: AnyChangeSpec, proposal: Record<string, unknown>): readonly ChangeField[] {
  if (typeof spec.fields !== "function") return spec.fields;
  const checked = spec.schema.safeParse(proposal);
  return checked.success ? spec.fields(checked.data) : [];
}

const steps = (key: string) => key.split(".");

/** The value at a field's key: a key of the proposal, or a path through its lists. */
function valueAt(proposal: unknown, key: string): unknown {
  let at: unknown = proposal;
  for (const step of steps(key)) {
    if (at === null || typeof at !== "object") return undefined;
    at = (at as Record<string, unknown>)[step];
  }
  return at;
}

/** Writes a value at a field's key, in place; a path that leads nowhere writes nothing. */
function writeAt(version: Record<string, unknown>, key: string, value: unknown): void {
  const path = steps(key);
  let at: unknown = version;
  for (const step of path.slice(0, -1)) {
    if (at === null || typeof at !== "object") return;
    at = (at as Record<string, unknown>)[step];
  }
  if (at !== null && typeof at === "object") (at as Record<string, unknown>)[path[path.length - 1]!] = value;
}

/** What a ticked check box holds in Edit's draft; an unticked one holds "". */
export const TICKED = "yes";

/** The proposal's fields as Edit shows them: each as text, an empty one as "", a check as TICKED or "". */
export function draftFrom(spec: AnyChangeSpec, proposal: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    fieldsOf(spec, proposal).map((f) => {
      const v = valueAt(proposal, f.key);
      if (f.kind === "check") return [f.key, v === true ? TICKED : ""];
      return [f.key, typeof v === "string" ? v : typeof v === "number" ? String(v) : ""];
    }),
  );
}

const DIGITS = /^\d+(\.\d+)?$/;

/**
 * The version an edit makes, checked: the proposal with Edit's fields put
 * back (an empty optional one as null, digits in a number field as a
 * number, a check as whether it is ticked), or null when it is not one the
 * change can carry out.
 */
export function editedVersion(spec: AnyChangeSpec, proposal: Record<string, unknown>, draft: Record<string, string>): Record<string, unknown> | null {
  const version = structuredClone(proposal);
  for (const f of fieldsOf(spec, proposal)) {
    const typed = (draft[f.key] ?? "").trim();
    if (f.kind === "check") {
      writeAt(version, f.key, typed === TICKED);
      continue;
    }
    writeAt(version, f.key, typed === "" && f.optional ? null : f.kind === "number" && DIGITS.test(typed) ? Number(typed) : typed);
  }
  const checked = spec.schema.safeParse(version);
  return checked.success ? (checked.data as Record<string, unknown>) : null;
}
