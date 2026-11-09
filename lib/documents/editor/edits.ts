/**
 * One change Rahat makes to a Rahat document's words (docs/documents-plan.md,
 * "The helper's four document tools", edit_text): the block it is aimed at,
 * named by its reference (its id, or "#3" for the third block of a document
 * never saved in the editor) or by a few of its words; what is done there
 * (replace the block, put new blocks after it, or add them at the end); and
 * the new blocks (./markdown.ts makes them from Rahat's words, each with a
 * new id).
 *
 * A replace carries the fingerprint of the block as Rahat read it
 * (./blocks.ts), and is refused when the block holds anything else now, so
 * Rahat never writes over words the person changed after it read them. A
 * fingerprint given with "insert after" is checked the same way.
 *
 * Pure: the tool checks an edit with it before proposing it, and the change
 * applies it again to the newest version when it is carried out.
 */

import { blockFingerprint, blockMarkdown, blockRef, topBlocks } from "./blocks";

type Json = Record<string, unknown>;

export const EDIT_OPERATIONS = ["replace", "insert_after", "append"] as const;
export type EditOperation = (typeof EDIT_OPERATIONS)[number];

export type Edit = {
  /** A block's reference, or a few of its words; null only to append. */
  target: string | null;
  operation: EditOperation;
  /** The new blocks; none to take a block out (replace only). */
  blocks: Json[];
  /** The target block's fingerprint as Rahat read it: needed to replace. */
  fingerprint: string | null;
};

/** Why an edit could not be made, for the tool to tell the model. */
export type EditRefusal = "no_target" | "not_found" | "several" | "changed" | "no_fingerprint" | "empty";

export type Applied =
  | {
      ok: true;
      body: Json;
      /** The target block's reference, as found; null for an append. */
      target: string | null;
      /** The new blocks' references and fingerprints, so Rahat can read or change them next. */
      made: { ref: string; fingerprint: string }[];
    }
  | { ok: false; why: EditRefusal };

/** A block's words as plain words for finding it by a quote: no Markdown marks, spaces run together, any case. */
export function plainWords(text: string): string {
  return text
    .replace(/<\/?u>/gi, "")
    .replace(/\\(.)/g, "$1")
    .replace(/[*_#|>`]/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The index of the block a target names: by its reference first, then by words it holds. */
export function findTarget(blocks: Json[], target: string): { ok: true; index: number } | { ok: false; why: "not_found" | "several" } {
  const asked = target.trim();
  const byRef = blocks.findIndex((b, i) => blockRef(b, i) === asked);
  if (byRef >= 0) return { ok: true, index: byRef };
  const quote = plainWords(asked.replace(/^["“']|["”']$/g, ""));
  if (quote.length < 3) return { ok: false, why: "not_found" };
  const holding = blocks.map((b, i) => (plainWords(blockMarkdown(b)).includes(quote) ? i : -1)).filter((i) => i >= 0);
  if (holding.length === 1) return { ok: true, index: holding[0]! };
  return { ok: false, why: holding.length === 0 ? "not_found" : "several" };
}

/** The document with the edit made, or why not. */
export function applyEdit(body: unknown, edit: Edit): Applied {
  const blocks = topBlocks(body);
  if (edit.operation !== "replace" && edit.blocks.length === 0) return { ok: false, why: "empty" };
  let at: number;
  let target: string | null = null;
  let removed = 0;
  if (edit.operation === "append") {
    at = blocks.length;
  } else {
    if (edit.target === null || edit.target.trim() === "") return { ok: false, why: "no_target" };
    const found = findTarget(blocks, edit.target);
    if (!found.ok) return found;
    const block = blocks[found.index]!;
    target = blockRef(block, found.index);
    if (edit.operation === "replace" && !edit.fingerprint) return { ok: false, why: "no_fingerprint" };
    if (edit.fingerprint && edit.fingerprint !== blockFingerprint(block)) return { ok: false, why: "changed" };
    at = edit.operation === "replace" ? found.index : found.index + 1;
    removed = edit.operation === "replace" ? 1 : 0;
  }
  const content = [...blocks.slice(0, at), ...edit.blocks, ...blocks.slice(at + removed)];
  const made = edit.blocks.map((b, i) => ({ ref: blockRef(b, at + i), fingerprint: blockFingerprint(b) }));
  return { ok: true, body: { type: "doc", content }, target, made };
}
