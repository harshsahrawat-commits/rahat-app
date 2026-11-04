/**
 * Every change Rahat can propose, by the name its card keeps. A card whose
 * change is not listed here (one taken out of Rahat since) can still be
 * read and declined, never approved.
 */

import { diaryChange } from "./diary";
import { registerChange } from "./register";
import type { AnyChangeSpec } from "./spec";

export * from "./spec";

const CHANGES: readonly AnyChangeSpec[] = [diaryChange, registerChange];

const BY_TOOL = new Map(CHANGES.map((c) => [c.tool, c]));

export function changeSpec(tool: string): AnyChangeSpec | null {
  return BY_TOOL.get(tool) ?? null;
}
