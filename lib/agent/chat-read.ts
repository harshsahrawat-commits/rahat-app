/**
 * Reads the person's chats with Rahat back: one chat, for the panel beside
 * the page (the Rahat bar, pull request 6), which keeps the current chat
 * while the person moves from page to page and reads it here on each new
 * page, and for the Your chats page (pull request 7); and the list of their
 * chats on that page, or those a search finds.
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
import type { ChatRow, ShownChat } from "./chat-turns";
import type { Side } from "./records";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * The chat, or null when it is not the person's here (or has gone); a failed
 * read throws. The school is left open only on the parent side's Your chats
 * page, whose list holds every school of the family's (listChats).
 */
export async function readChat(db: ServerSupabase, where: { schoolId: string | null; side: Side }, chatId: string): Promise<ShownChat | null> {
  let read = db.from("rahat_chats").select("id, title, school_id, started_at").eq("id", chatId);
  if (where.schoolId) read = read.eq("school_id", where.schoolId);
  const chat = readData(await read.eq("side", where.side).maybeSingle());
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
    schoolId: chat.school_id,
    startedAt: chat.started_at,
    messages: messages.map((m) => ({
      author: m.author === "person" ? "person" : "rahat",
      body: m.body,
      stopped: m.author !== "person" && m.run_id !== null && cancelled.has(m.run_id),
    })),
  };
}

/** The most chats the list shows; the clock removes a chat 30 days after its last message. */
export const CHAT_LIST_MAX = 200;

/** A search's words as a pattern for ilike: its own %, _ and \ taken literally. */
export function containsPattern(words: string): string {
  return `%${words.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * The person's chats on one side, newest first: at one school (the staff
 * side, whose address names it) or at every school of theirs (the parent
 * side, a family's children can be at two). With search words, only the
 * chats whose name or any message holds them, in any case. A failed read
 * throws.
 */
export async function listChats(db: ServerSupabase, where: { schoolId: string | null; side: Side }, search: string | null = null): Promise<ChatRow[]> {
  const words = search?.replace(/\s+/g, " ").trim() ?? "";
  let found: Set<string> | null = null;
  if (words.length > 0) {
    // The chats whose messages hold the words; their names are matched below.
    let inMessages = db.from("rahat_messages").select("chat_id").ilike("body", containsPattern(words)).limit(1000);
    if (where.schoolId) inMessages = inMessages.eq("school_id", where.schoolId);
    found = new Set((readData(await inMessages) ?? []).map((m) => m.chat_id));
  }
  let chats = db.from("rahat_chats").select("id, title, school_id, last_message_at").eq("side", where.side).order("last_message_at", { ascending: false }).limit(CHAT_LIST_MAX);
  if (where.schoolId) chats = chats.eq("school_id", where.schoolId);
  const rows = readData(await chats) ?? [];
  const lower = words.toLowerCase();
  return rows
    .filter((c) => found === null || found.has(c.id) || c.title.toLowerCase().includes(lower))
    .map((c) => ({ id: c.id, title: c.title, schoolId: c.school_id, lastMessageAt: c.last_message_at }));
}
