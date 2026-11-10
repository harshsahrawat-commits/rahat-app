/**
 * The answers Rahat drafted for the person to families' questions, for the
 * Questions page (capability 3, R12; lib/admissions/prepared-answers.ts):
 * for each open question, the person's newest waiting answer card on it,
 * read under their own sign-in (only their own cards pass `rahat_cards`' row
 * rule). A failed read throws, as every page read does.
 */

import { CARD_COLUMNS, shownCard, type CardRow, type ShownCard } from "@/lib/agent/cards";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { PREPARED_ANSWER_TOOL } from "@/lib/admissions/prepared-answers";
import { readData } from "@/lib/supabase/read-guard";

export async function readPreparedAnswers(db: ServerSupabase, schoolId: string, questionIds: readonly string[], now: Date = new Date()): Promise<Map<string, ShownCard>> {
  if (questionIds.length === 0) return new Map();
  const rows = (readData(
    await db
      .from("rahat_cards")
      .select(`${CARD_COLUMNS}, created_at`)
      .eq("school_id", schoolId)
      .eq("side", "staff")
      .eq("tool", PREPARED_ANSWER_TOOL)
      .eq("status", "waiting")
      .gt("expires_at", now.toISOString())
      .in("proposal->>questionId", [...questionIds])
      .order("created_at", { ascending: false }),
  ) ?? []) as (CardRow & { created_at: string })[];
  const cards = new Map<string, ShownCard>();
  for (const row of rows) {
    const id = (row.proposal as Record<string, unknown> | null)?.questionId;
    // The newest first, so the first card for a question is the one shown.
    if (typeof id === "string" && !cards.has(id)) cards.set(id, shownCard(row, null, now));
  }
  return cards;
}
