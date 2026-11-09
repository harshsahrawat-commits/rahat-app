/**
 * What a change to one of the school's layouts needs beyond a change to a
 * document (./edits.ts), for the admin changing a layout by telling Rahat in
 * words (lib/agent/tools/layouts.ts proposes it, lib/agent/changes/
 * layouts-run.ts carries it out): Rahat's words made into the layout's
 * blocks with each record's place, written {{child.name}}, and the rule that
 * a block still holding a place for the admin to settle is never replaced.
 *
 * Pure, with nothing that runs only on the server or only in the browser.
 */

import type { Unplaced } from "../example-layout";
import { fieldChip, fieldFor } from "../fields";
import { blockId, topBlocks } from "./blocks";
import { findTarget } from "./edits";
import { blocksFromMarkdown, withRecordPlaces } from "./markdown";

type Json = Record<string, unknown>;

/** A record's place as a layout keeps it, for a {{key}} Rahat wrote; null for a key Rahat does not keep. */
export const recordPlace = (key: string): Json | null => (fieldFor(key) ? fieldChip(key) : null);

/** Rahat's words as the layout's blocks: Markdown, with each {{key}} made into that record's place. */
export function layoutBlocks(words: string): Json[] {
  return withRecordPlaces(blocksFromMarkdown(words), recordPlace);
}

/** Whether an edit replaces a block that still holds a place the admin is to settle (../example-layout.ts). */
export function touchesPlace(body: unknown, unplaced: readonly Unplaced[], operation: string, target: string | null): boolean {
  if (operation !== "replace" || target === null) return false;
  const blocks = topBlocks(body);
  const found = findTarget(blocks, target);
  if (!found.ok) return false;
  const id = blockId(blocks[found.index]!);
  return id !== null && unplaced.some((u) => u.blockId === id);
}
