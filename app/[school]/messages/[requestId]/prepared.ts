/**
 * The reply Rahat prepared on one conversation, for its page (capability 3,
 * R12; lib/requests/prepared.ts): the person's newest waiting reply card on
 * it, made since its last message, read under their own sign-in (only their
 * own cards pass `rahat_cards`' row rule). A failed read throws, as every
 * page read does.
 */

import { CARD_COLUMNS, shownCard, type CardRow, type ShownCard } from "@/lib/agent/cards";
import { PREPARED_REPLY_TOOL } from "@/lib/requests/prepared";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "@/lib/agent/tools/context";

export async function readPreparedReply(db: ServerSupabase, schoolId: string, request: { id: string; lastMessageAt: string }, now: Date = new Date()): Promise<ShownCard | null> {
  const row = readData(
    await db
      .from("rahat_cards")
      .select(`${CARD_COLUMNS}, created_at`)
      .eq("school_id", schoolId)
      .eq("side", "staff")
      .eq("tool", PREPARED_REPLY_TOOL)
      .eq("status", "waiting")
      .gt("expires_at", now.toISOString())
      .eq("proposal->>requestId", request.id)
      .gte("created_at", request.lastMessageAt)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as (CardRow & { created_at: string }) | null;
  return row ? shownCard(row, null, now) : null;
}
