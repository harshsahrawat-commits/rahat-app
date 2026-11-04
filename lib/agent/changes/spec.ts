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

/** One field Edit opens on the card, read from and written to the proposal's key of the same name. */
export type ChangeField = {
  key: string;
  label: string;
  kind: "text" | "date";
  /** An empty optional field is written as null. */
  optional?: boolean;
  /** A line under the field. */
  hint?: string;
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
  fields: readonly ChangeField[];
};

/** A change of any proposal, as the list of them holds it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyChangeSpec = ChangeSpec<any>;

/** The proposal's fields as Edit shows them: each as text, an empty one as "". */
export function draftFrom(spec: AnyChangeSpec, proposal: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(spec.fields.map((f) => [f.key, typeof proposal[f.key] === "string" ? (proposal[f.key] as string) : ""]));
}

/**
 * The version an edit makes, checked: the proposal with Edit's fields put
 * back (an empty optional one as null), or null when it is not one the
 * change can carry out.
 */
export function editedVersion(spec: AnyChangeSpec, proposal: Record<string, unknown>, draft: Record<string, string>): Record<string, unknown> | null {
  const version: Record<string, unknown> = { ...proposal };
  for (const f of spec.fields) {
    const typed = (draft[f.key] ?? "").trim();
    version[f.key] = typed === "" && f.optional ? null : typed;
  }
  const checked = spec.schema.safeParse(version);
  return checked.success ? (checked.data as Record<string, unknown>) : null;
}
