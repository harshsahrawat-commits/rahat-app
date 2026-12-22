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
  /**
   * The person's own words already decided it, so it is carried out as soon
   * as it is kept, with Undo for 30 minutes, and the card shows it done: a
   * reminder that goes off once (the owner, 6 November 2026, answering
   * #622). Only while the person is asking themselves (../socket.ts); in a
   * run Rahat's clock started it waits for Approve like any card.
   */
  setAtOnce?: boolean;
};

/**
 * A button under Rahat's answer that opens one of the person's own pages
 * ("Notice: Trip forms"), where their own presses are. A read makes
 * it from the record it read, never from the model's words, and the socket
 * keeps only a path on Rahat's own site (ownPath, below).
 */
export type PageLink = {
  href: string;
  title: string;
  /**
   * A button the answer's own words point to ("the button below asks Ritu
   * Sharma"): shown before the reads' buttons and never pushed out by reads
   * that finished sooner, since the words would otherwise promise a button
   * that isn't there.
   */
  first?: true;
};

/** A path on Rahat's own site ("/parent/notices/…"), never another site's address: what a button may open. */
export function ownPath(href: string): boolean {
  return href.length <= 300 && /^\/(?![/\\])[^\s\\]*$/.test(href);
}

export type ToolOutcome = {
  /** What the model is handed back. Kept, cut short if long, for the next question's replay. */
  output: unknown;
  /** A short line of what came back, for the step's record (`rahat_steps.result`). */
  line: string;
  /** The card a proposing tool puts in front of the person; nothing changes until they approve it. */
  card?: CardProposal;
  /** Buttons to the person's own pages for what this read found, shown under Rahat's answer. */
  links?: PageLink[];
};

export type RahatTool<I = unknown> = {
  name: string;
  does: ToolKind;
  /** What it is for, in the school's own words, for the model. */
  description: string;
  input: z.ZodType<I>;
  run(input: I, signal: AbortSignal | undefined, turn?: ToolTurn): Promise<ToolOutcome>;
};

/**
 * What a tool may know of the chat it runs in, beside its input: the
 * register card takes only children the person named (#631). Absent when a
 * tool is run outside a chat (a test, a card's own check).
 */
export type ToolTurn = {
  /** What the person has said in this chat so far, this question included, one message a line. */
  heard: string;
  /**
   * This question's own words when the person typed every one of them, so a
   * child's name in it is spelled as they meant; null or absent when they
   * spoke any of it, or Rahat cannot tell, and the speech service chose the
   * spelling (#1550).
   */
  typed?: string | null;
  /**
   * Each of the person's messages in this chat, oldest first, this question
   * last, with whether they typed every word of it: a name is judged by the
   * message it came in, typed or spoken, and a Section named before it says
   * nothing of which child it is (the review of #1636). Absent, `heard` is
   * read one message a line, the last typed when `typed` says so.
   */
  said?: readonly SaidMessage[];
  /** Rahat's last message in this chat, when the person's words answer it: "yes" to "Did you mean Vinay Kumar?" picks Vinay. */
  rahatAsked?: string | null;
};

/** One of the person's messages in a chat, and whether they typed every word of it (#1550). */
export type SaidMessage = { words: string; typed: boolean };

/** A tool of any input, as a list of them holds it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRahatTool = RahatTool<any>;
