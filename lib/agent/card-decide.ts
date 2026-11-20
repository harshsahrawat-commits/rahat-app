/**
 * A person's tap on one of Rahat's cards, and on Undo (docs/rahat-bar.md,
 * decision 2; the Rahat bar, pull request 8): what POST /api/rahat/card and
 * POST /api/rahat/undo do, and on the parent side POST
 * /api/parent/rahat/card and /undo (lib/agent/parent-card-route.ts).
 *
 * Approve or Decline. The card is read under the person's own sign-in, so
 * only their own waiting card in this school is found. An approved version
 * (the person's edit, or the proposal as it was) is checked against the
 * change's own shape first (lib/agent/changes/), then decided through
 * rahat_decide_card(), which refuses a card already decided or expired, so a
 * second tap anywhere (the chat, "Waiting for you", the bell) is told so
 * and nothing is done twice. Rahat's server then carries out exactly the
 * approved version, under the person's sign-in, and records what came of
 * it: the change step, with its way back, on the question the card was
 * proposed in, and the card's outcome (done, or failed with nothing
 * changed).
 *
 * Undo, for 30 minutes after the change, once, on the person's own change
 * step. The change's own undo looks at the record first and leaves it as it
 * is when it was changed since; either way the Undo is recorded once.
 *
 * Rahat's records are written through a CardStore (./card-records.ts holds
 * the real one, with the service role), so these run in tests without a
 * database.
 */

import { readData } from "@/lib/supabase/read-guard";
import { CARD_COLUMNS, CARD_WORDS, shownCard, undoUntil, type CardRow, type ShownCard } from "./cards";
import { BAR_WORDS } from "./bar-words";
import type { Side } from "./records";
import type { ChangeRuntime, JsonObject } from "./changes/carry-out";
import { changeSpec } from "./changes";
import type { ServerSupabase } from "./tools/context";

export type ChangeStep = {
  schoolId: string;
  runId: string;
  cardId: string;
  tool: string;
  input: JsonObject;
  summary: string;
  before: JsonObject | null;
  after: JsonObject;
  undoWith: JsonObject;
  cannotUndo: boolean;
  doneAt: Date;
};

/** Rahat's own record of what came of a card, which only its server writes. */
export interface CardStore {
  /** The change step, numbered next in the card's question. Answers its id. */
  addChange(step: ChangeStep): Promise<string>;
  outcome(cardId: string, outcome: { done: true } | { done: false; reason: string }, at: Date): Promise<void>;
  /** False when another Undo was recorded first. */
  undone(stepId: string, outcome: "undone" | "changed_since", at: Date): Promise<boolean>;
}

export type CardDeps = {
  /** The person's own sign-in. */
  db: ServerSupabase;
  schoolId: string;
  slug: string;
  store: CardStore;
  /** The side the tap is on: only the person's cards and changes on that side are found. Staff when left out. */
  side?: Side;
  /** The side's own changes: a parent's runtime knows only the parent's, so a card on one side never carries out the other's. */
  runtime(tool: string): ChangeRuntime | null;
  now?: () => Date;
};

export type Refused = { ok: false; status: number; error: string };

/** `told` and `link` come from a change carried out (Carried): what a set-at-once card tells the model, and its button. */
export type CardAnswer = { ok: true; card: ShownCard; words: string | null; told?: JsonObject; link?: { href: string; title: string } } | Refused;

const refused = (status: number, error: string): Refused => ({ ok: false, status, error });

const isObject = (v: unknown): v is JsonObject => v !== null && typeof v === "object" && !Array.isArray(v);

/** Two versions alike whatever the order of their keys (the database keeps a proposal's keys in its own order). */
function sameVersion(a: unknown, b: unknown): boolean {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(sorted) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

/** The database's refusal of a decision, in the person's words. */
function decisionRefused(error: { hint?: string | null }): Refused {
  if (error.hint === "rahat_card_decided") return refused(409, CARD_WORDS.refused.decided);
  if (error.hint === "rahat_card_expired") return refused(410, CARD_WORDS.refused.expired);
  if (error.hint === "rahat_not_yours") return refused(404, CARD_WORDS.refused.gone);
  return refused(502, BAR_WORDS.unreachable);
}

export async function decideCard(
  deps: CardDeps,
  tap: { cardId: string; decision: "approve" | "decline"; final: JsonObject | null },
): Promise<CardAnswer> {
  const now = deps.now ?? (() => new Date());
  const row = readData(
    await deps.db.from("rahat_cards").select(CARD_COLUMNS).eq("id", tap.cardId).eq("school_id", deps.schoolId).eq("side", deps.side ?? "staff").maybeSingle(),
  ) as CardRow | null;
  if (!row) return refused(404, CARD_WORDS.refused.gone);
  if (tap.decision === "decline" && tap.final !== null) return refused(400, BAR_WORDS.unreachable);

  // An approval is checked before it is decided: a card whose change Rahat
  // no longer has, or a version the change cannot carry out, stays waiting.
  let version: JsonObject | null = null;
  let runtime: ChangeRuntime | null = null;
  if (tap.decision === "approve") {
    const spec = changeSpec(row.tool);
    runtime = deps.runtime(row.tool);
    if (!spec || !runtime) return refused(409, CARD_WORDS.refused.unknown);
    const checked = spec.schema.safeParse(tap.final ?? row.proposal);
    if (!checked.success || !isObject(checked.data)) return refused(400, CARD_WORDS.refused.notValid);
    version = checked.data;
  }

  const decided = await deps.db.rpc("rahat_decide_card", {
    p_card: row.id,
    p_decision: tap.decision,
    // The proposal as it was is approved as null, which the function takes as the proposal.
    p_final: (tap.final === null ? null : version) as never,
  });
  if (decided.error) return decisionRefused(decided.error);
  const at = now();
  if (tap.decision === "decline" || !runtime || !version) {
    return { ok: true, card: shownCard({ ...row, status: "declined" }, null, at), words: null };
  }

  const edited = tap.final !== null && !sameVersion(version, row.proposal);
  const approved: CardRow = { ...row, status: "approved", final: version, edited };
  let carried;
  try {
    carried = await runtime.carryOut(version, { slug: deps.slug, db: deps.db, cardId: row.id });
  } catch (error) {
    console.error("[rahat] a card could not be carried out:", error instanceof Error ? error.name : "error");
    carried = { ok: false as const, reason: "error", words: BAR_WORDS.unreachable };
  }
  const doneAt = now();
  if (!carried.ok) {
    await deps.store.outcome(row.id, { done: false, reason: carried.reason }, doneAt);
    return { ok: true, card: shownCard({ ...approved, outcome: "failed", outcome_reason: carried.reason }, null, doneAt), words: carried.words };
  }

  // The change happened: its step keeps the way back. A card whose
  // question has gone (its run removed) keeps only its outcome, with no Undo.
  let stepId: string | null = null;
  if (row.run_id) {
    try {
      stepId = await deps.store.addChange({
        schoolId: deps.schoolId,
        runId: row.run_id,
        cardId: row.id,
        tool: row.tool,
        input: version,
        summary: carried.summary,
        before: carried.before,
        after: carried.after,
        undoWith: carried.undoWith,
        cannotUndo: row.cannot_undo,
        doneAt,
      });
    } catch (error) {
      console.error("[rahat] a change could not be put on record:", error instanceof Error ? error.message : "error");
    }
  }
  await deps.store.outcome(row.id, { done: true }, doneAt);
  const change = stepId ? { id: stepId, card_id: row.id, summary: carried.summary, done_at: doneAt.toISOString(), undo_outcome: null } : null;
  return {
    ok: true,
    card: shownCard({ ...approved, outcome: "done" }, change, doneAt),
    words: null,
    ...(carried.told ? { told: carried.told } : {}),
    ...(carried.link ? { link: carried.link } : {}),
  };
}

export type UndoAnswer = { ok: true; undo: "undone" | "changed_since"; words?: string } | Refused;

type StepRow = {
  id: string;
  run_id: string;
  card_id: string | null;
  tool: string;
  does: string;
  done_at: string;
  cannot_undo: boolean;
  after_state: unknown;
  undo_with: unknown;
  undo_at: string | null;
};

export async function undoChange(deps: CardDeps, tap: { stepId: string }): Promise<UndoAnswer> {
  const now = deps.now ?? (() => new Date());
  const step = readData(
    await deps.db
      .from("rahat_steps")
      .select("id, run_id, card_id, tool, does, done_at, cannot_undo, after_state, undo_with, undo_at")
      .eq("id", tap.stepId)
      .eq("school_id", deps.schoolId)
      .maybeSingle(),
  ) as StepRow | null;
  // The step is read through its question's own rule: only the person's own,
  // at this school, on the side of the tap.
  const run = step ? readData(await deps.db.from("rahat_runs").select("side").eq("id", step.run_id).maybeSingle()) : null;
  if (!step || !run || run.side !== (deps.side ?? "staff") || step.does !== "change") return refused(404, CARD_WORDS.refused.gone);
  if (step.cannot_undo) return refused(409, CARD_WORDS.cannotUndo);
  if (step.undo_at !== null) return refused(409, CARD_WORDS.refused.undoDone);
  if (now() >= undoUntil(step.done_at)) return refused(409, CARD_WORDS.refused.undoClosed);
  const runtime = deps.runtime(step.tool);
  if (!runtime) return refused(409, CARD_WORDS.refused.unknown);

  let undone;
  try {
    undone = await runtime.undo(
      { after: isObject(step.after_state) ? step.after_state : null, undoWith: isObject(step.undo_with) ? step.undo_with : null },
      { slug: deps.slug, db: deps.db, cardId: step.card_id ?? step.id },
    );
  } catch (error) {
    console.error("[rahat] a change could not be undone:", error instanceof Error ? error.name : "error");
    return refused(502, BAR_WORDS.unreachable);
  }
  if (!undone.ok) return refused(409, undone.words);
  const first = await deps.store.undone(step.id, undone.outcome, now());
  if (!first) return refused(409, CARD_WORDS.refused.undoDone);
  return { ok: true, undo: undone.outcome, ...(undone.words ? { words: undone.words } : {}) };
}
