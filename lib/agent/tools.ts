/**
 * What a Rahat tool is, as the loop sees it. The registry of real tools, one
 * file per flow under lib/agent/tools/, comes with pull request 4 of the
 * Rahat bar; this is the shape they fill.
 *
 * A tool calls the same operation a screen calls, inside the person's own
 * visit and under their sign-in (docs/ai-execution-rules.md, "Give agents
 * documented tools"), so the database decides exactly as it does for the
 * screen. The loop holds no authority of its own.
 *
 * A tool that changes a record ("change") comes with the cards and the
 * 30-minute Undo (pull request 8), because such a step needs its line in
 * "What Rahat did for you", its before-state and its way back; until then
 * a tool reads, opens a page or drafts words.
 */

import type { z } from "zod";

/** What kind of step a tool takes, as `rahat_steps.does` records it. */
export type ToolKind = "read" | "go" | "draft";

/** Tool names the model sees and `rahat_steps.tool` keeps: lower case, digits and underscores. */
export const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

export type ToolOutcome = {
  /** What the model is handed back. Kept, cut short if long, for the next question's replay. */
  output: unknown;
  /** A short line of what came back, for the step's record (`rahat_steps.result`). */
  line: string;
};

export type RahatTool<I = unknown> = {
  name: string;
  does: ToolKind;
  /** What it is for, in the school's own words, for the model. */
  description: string;
  input: z.ZodType<I>;
  run(input: I, signal: AbortSignal | undefined): Promise<ToolOutcome>;
};

/** A tool of any input, as a list of them holds it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRahatTool = RahatTool<any>;
