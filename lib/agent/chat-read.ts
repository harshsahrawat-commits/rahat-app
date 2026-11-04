/**
 * Reads one of the person's chats with Rahat back, for the panel beside the
 * page (the Rahat bar, pull request 6): the panel keeps the current chat
 * while the person moves from page to page, and each new page reads it here
 * to draw it again.
 *
 * The read runs under the person's own sign-in, so the database's own rule
 * keeps it to their chats while they belong to the school on that side
 * (rahat_chats_own, supabase/migrations/20261104120000_rahat_records.sql);
 * the school and side here keep a chat to the place it was asked in. Only
 * what the person saw goes back: who said it and the words, never the tool
 * calls a message carries for the model.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";
import type { ShownChat } from "./chat-turns";
import type { Side } from "./records";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** The chat, or null when it is not the person's here (or has gone); a failed read throws. */
export async function readChat(db: ServerSupabase, where: { schoolId: string; side: Side }, chatId: string): Promise<ShownChat | null> {
  const chat = readData(
    await db.from("rahat_chats").select("id, title").eq("id", chatId).eq("school_id", where.schoolId).eq("side", where.side).maybeSingle(),
  );
  if (!chat) return null;
  const [messageRead, runRead] = await Promise.all([
    db.from("rahat_messages").select("author, body, run_id").eq("chat_id", chat.id).order("n"),
    db.from("rahat_runs").select("id, outcome").eq("chat_id", chat.id),
  ]);
  const messages = readData(messageRead) ?? [];
  // An answer cut off by the person leaving the page is marked, so the
  // panel can say why it stops.
  const cancelled = new Set((readData(runRead) ?? []).filter((r) => r.outcome === "cancelled").map((r) => r.id));
  return {
    id: chat.id,
    title: chat.title,
    messages: messages.map((m) => ({
      author: m.author === "person" ? "person" : "rahat",
      body: m.body,
      stopped: m.author !== "person" && m.run_id !== null && cancelled.has(m.run_id),
    })),
  };
}
