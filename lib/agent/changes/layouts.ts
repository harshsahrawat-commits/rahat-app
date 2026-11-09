/**
 * The admin changing one of the school's layouts by telling Rahat in words
 * (docs/documents-plan.md: "the admin changing a layout in words", with the
 * Rahat bar; decision 7: "anyone or the helper proposes, the admin
 * activates"). On a report card stage's page, or one of the school's other
 * documents' page, in School set-up › Documents, "Put the child's date of
 * birth under the name" changes the layout's draft: one block replaced, new
 * blocks put after one, or added at the end, as edit_text changes a
 * document (lib/documents/editor/edits.ts), with records' places written as
 * {{child.date_of_birth}}.
 *
 * Only ever the draft. When there is none it is made from the version in
 * use, as Make changes on the page makes it, and nothing is used for any
 * report card or document until the admin presses "Put these changes in
 * use" on the page. Changing a draft no one uses changes no record, so the
 * card is carried out as soon as Rahat proposes it, with Undo for 30
 * minutes (CardProposal.setAtOnce), and shows on the admin's page at once.
 * Putting a version in use is never Rahat's.
 *
 * Pure: the card in the browser draws from this, and ./layouts-run.ts
 * carries it out.
 */

import { z } from "zod";
import { EDIT_OPERATIONS } from "@/lib/documents/editor/edits";
import { MARKDOWN_MAX } from "@/lib/documents/editor/markdown";
import { fieldFor } from "@/lib/documents/fields";
import { HPC_STAGES } from "@/lib/documents/hpc";
import { firstWords } from "./documents";
import type { ChangeSpec } from "./spec";

export const CHANGE_LAYOUT_TOOL = "change_layout";

/** The layout whose page is open: a report card stage's, or one of the school's other documents' (named by any of its versions). */
export const LayoutOnScreen = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), stage: z.enum(HPC_STAGES) }),
  z.object({ type: z.literal("document"), layoutId: z.uuid() }),
]);
export type LayoutOnScreen = z.infer<typeof LayoutOnScreen>;

export const ChangeLayout = z.object({
  layout: LayoutOnScreen,
  /** The layout's name, for the card ("Middle stage", "Bonafide certificate"). */
  name: z.string().trim().min(1).max(100),
  operation: z.enum(EDIT_OPERATIONS),
  /** The block's reference as the tool found it; null to add at the end. */
  target: z.string().trim().min(1).max(200).nullable(),
  /** The block's first words, for the card. */
  targetWords: z.string().max(200).nullable(),
  /** Rahat's new words, as Markdown with records as {{key}}; empty to take the block out. */
  words: z.string().max(MARKDOWN_MAX),
  /** The block's fingerprint as Rahat read it, checked again when it is carried out. */
  fingerprint: z.string().trim().min(1).max(40).nullable(),
});
export type ChangeLayout = z.infer<typeof ChangeLayout>;

/** What "What Rahat did for you" and the card say once it is changed. */
export function layoutSummary(p: Pick<ChangeLayout, "name">): string {
  const name = p.name.replace(/\s+/g, " ").trim();
  return `Changed the draft of ${name.length <= 100 ? name : `${name.slice(0, 99).trimEnd()}…`}`;
}

/** Records' places as the admin's page labels them, "[Date of birth]" for {{child.date_of_birth}}, for the card. */
function asLabels(words: string): string {
  return words.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (all, key: string) => {
    const field = fieldFor(key.trim());
    return field ? `[${field.label}]` : all;
  });
}

/** The block a change is beside, as the card names it: its first words, or what it is when it holds no words of its own. */
function blockWords(words: string | null): string {
  if (!words) return "a part of the page";
  if (/^\[the school['’]s letterhead\]$/i.test(words)) return "the school's letterhead";
  if (/^\[page break\]$/i.test(words)) return "the page break";
  return `"${asLabels(words)}"`;
}

function whereLine(p: ChangeLayout): string {
  const at = blockWords(p.targetWords);
  if (p.operation === "append") return "At the end of the page";
  if (p.operation === "insert_after") return `After ${at}`;
  return p.words.trim() ? `In place of ${at}` : `Takes out ${at}`;
}

export const changeLayoutChange: ChangeSpec<ChangeLayout> = {
  tool: CHANGE_LAYOUT_TOOL,
  title: "Change the draft",
  schema: ChangeLayout,
  lines: (p) =>
    [
      p.name,
      whereLine(p),
      p.words.trim() && firstWords(asLabels(p.words)) ? `New words: ${firstWords(asLabels(p.words))}` : null,
      "Saved in the draft, on your page at once; used only once you put it in use",
    ].filter((l): l is string => l !== null),
  fields: [],
};
