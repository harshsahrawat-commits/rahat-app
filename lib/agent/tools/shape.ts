/**
 * What a Rahat tool is, as the loop sees it: the shape every tool in the
 * registry (./index.ts, one file per flow beside it) fills.
 *
 * A tool calls the same operation a screen calls, inside the person's own
 * visit and under their sign-in (docs/ai-execution-rules.md, "Give agents
 * documented tools"), so the database decides exactly as it does for the
 * screen. The loop holds no authority of its own.
 *
 * A tool never changes a record itself. A tool for a change (the diary,
 * then the register, marks and the rest: pull requests 8 to 15) proposes
 * it: its outcome carries a card, which the socket keeps and shows, and
 * nothing is written until the person presses Approve. Then Rahat's server
 * carries out exactly the approved version under the person's own sign-in
 * and records that as the change step, with its way back
 * (lib/agent/changes/, lib/agent/card-decide.ts). So the proposing step is
 * recorded as a draft, and only the carrying out as a change.
 */

import type { z } from "zod";

/** What kind of step a tool takes, as `rahat_steps.does` records it. */
export type ToolKind = "read" | "go" | "draft";

/** Tool names the model sees and `rahat_steps.tool` keeps: lower case, digits and underscores. */
export const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

/** A change a tool proposes: the card the person decides (`rahat_cards`). */
export type CardProposal = {
  /** The change it carries out once approved (lib/agent/changes/index.ts). */
  tool: string;
  /** Its title on the card: "Add to your diary". */
  title: string;
  /** What Rahat proposes, in the change's own shape, already checked against the records. */
  proposal: Record<string, unknown>;
  /** Said on the card before the tap: an email sent or a list seen cannot be called back. */
  cannotUndo: boolean;
};

export type ToolOutcome = {
  /** What the model is handed back. Kept, cut short if long, for the next question's replay. */
  output: unknown;
  /** A short line of what came back, for the step's record (`rahat_steps.result`). */
  line: string;
  /** The card a proposing tool puts in front of the person; nothing changes until they approve it. */
  card?: CardProposal;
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
