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
 * calls a message carries for the model, and the cards Rahat proposed
 * under the answer they came with, as they stand now (decided, done,
 * undone or expired), so a card decided anywhere reads the same here, and
 * the buttons to the person's own pages the answer showed.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";
import { CARD_COLUMNS, CHANGE_COLUMNS, shownCard, type CardRow, type ChangeRow, type DoneChange, type ShownCard } from "./cards";
import type { ChatRow, ShownChat } from "./chat-turns";
import type { Side } from "./records";
import { ownPath, type PageLink } from "./tools/shape";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * The chat, or null when it is not the person's here (or has gone); a failed
 * read throws. The school is left open only on the parent side's Your chats
 * page, whose list holds every school of the family's (listChats).
 */
export async function readChat(
  db: ServerSupabase,
  where: { schoolId: string | null; side: Side },
  chatId: string,
  now: Date = new Date(),
): Promise<ShownChat | null> {
  let read = db.from("rahat_chats").select("id, title, school_id, started_at").eq("id", chatId);
  if (where.schoolId) read = read.eq("school_id", where.schoolId);
  const chat = readData(await read.eq("side", where.side).maybeSingle());
  if (!chat) return null;
  const [messageRead, runRead, cardRead] = await Promise.all([
    db.from("rahat_messages").select("author, body, run_id, parts").eq("chat_id", chat.id).order("n"),
    db.from("rahat_runs").select("id, outcome").eq("chat_id", chat.id),
    db.from("rahat_cards").select(CARD_COLUMNS).eq("chat_id", chat.id).order("created_at"),
  ]);
  const messages = readData(messageRead) ?? [];
  const cards = await withChanges(db, (readData(cardRead) ?? []) as CardRow[], now);
  // Each card under the answer of the question it was proposed in; one
  // whose question has gone, after the last answer. An answer OpenAI's
  // backup wrote after Claude broke off, before 10 November 2026, also
  // carries the cards Claude's steps proposed (its took_over part, records.ts).
  const runsOf = (m: { run_id: string | null; parts: unknown }) => [...(m.run_id ? [m.run_id] : []), ...tookOver(m.parts)];
  const answered = new Set(messages.filter((m) => m.author !== "person").flatMap(runsOf));
  const cardsOf = (runs: string[], last: boolean) => cards.filter((c) => (c.runId !== null && answered.has(c.runId) ? runs.includes(c.runId) : last));
  const lastRahat = messages.findLastIndex((m) => m.author !== "person");
  // An answer cut off by the person leaving the page is marked, so the
  // panel can say why it stops.
  const cancelled = new Set((readData(runRead) ?? []).filter((r) => r.outcome === "cancelled").map((r) => r.id));
  return {
    id: chat.id,
    title: chat.title,
    schoolId: chat.school_id,
    startedAt: chat.started_at,
    messages: messages.map((m, i) => {
      const shown = { author: m.author === "person" ? ("person" as const) : ("rahat" as const), body: m.body, stopped: m.author !== "person" && m.run_id !== null && cancelled.has(m.run_id) };
      if (m.author === "person") return shown;
      const mine = cardsOf(runsOf(m), i === lastRahat);
      const links = linksIn(m.parts);
      return { ...shown, ...(mine.length > 0 ? { cards: mine } : {}), ...(links.length > 0 ? { links } : {}) };
    }),
  };
}

/** The reason a Claude run that handed its question to OpenAI's backup ended with (`rahat_runs.reason`), before the backup was removed on 10 November 2026. */
export const HANDED_TO_BACKUP = "backup";

/** The runs of Claude's an answer's backup took over, as the socket kept them in its parts before 10 November 2026. */
export function tookOver(parts: unknown): string[] {
  if (!Array.isArray(parts)) return [];
  return parts.flatMap((p: unknown) => {
    const t = p as { type?: unknown; runId?: unknown } | null;
    return t?.type === "took_over" && typeof t.runId === "string" ? [t.runId] : [];
  });
}

/** The buttons an answer showed, as the socket kept them in its parts: only paths on Rahat's own site. */
export function linksIn(parts: unknown): PageLink[] {
  if (!Array.isArray(parts)) return [];
  return parts.flatMap((p: unknown) => {
    const l = p as { type?: unknown; href?: unknown; title?: unknown } | null;
    return l?.type === "link" && typeof l.href === "string" && typeof l.title === "string" && ownPath(l.href) ? [{ href: l.href, title: l.title }] : [];
  });
}

/**
 * The cards as the person sees them, each approved one with its change step,
 * and each one proposed by a run Rahat's clock made while they were away
 * with when that run started (step 18a), from their own runs
 * (rahat_runs_own). A failed read throws.
 */
export async function withChanges(db: ServerSupabase, rows: readonly CardRow[], now: Date): Promise<ShownCard[]> {
  const approved = rows.filter((r) => r.status === "approved").map((r) => r.id);
  const runIds = [...new Set(rows.map((r) => r.run_id).filter((id): id is string => id !== null))];
  const [changeRead, awayRead] = await Promise.all([
    approved.length === 0 ? null : db.from("rahat_steps").select(CHANGE_COLUMNS).eq("does", "change").in("card_id", approved),
    runIds.length === 0 ? null : db.from("rahat_runs").select("id, started_at").eq("started_by", "while_away").in("id", runIds),
  ]);
  const changes = changeRead ? ((readData(changeRead) ?? []) as ChangeRow[]) : [];
  const away = new Map(awayRead ? (readData(awayRead) ?? []).map((r) => [r.id, r.started_at] as const) : []);
  return rows.map((r) => {
    const card = shownCard(r, changes.find((c) => c.card_id === r.id) ?? null, now);
    const awayAt = r.run_id ? away.get(r.run_id) : undefined;
    return awayAt ? { ...card, awayAt } : card;
  });
}

/** A card waiting for the person, with the chat it was proposed in (null once that chat has gone) and when. */
export type WaitingCardRead = { card: ShownCard; chat: { id: string; title: string } | null; createdAt: string };

/**
 * The person's cards waiting at this school and side, the newest first, for
 * "Waiting for you", the bell (app/[school]/waiting.ts) and Your chats: only
 * their own (rahat_cards_own), still waiting and inside their 7 days, even
 * before the clock's next pass marks an old one expired. A failed read throws.
 */
export async function readWaitingCards(db: ServerSupabase, where: { schoolId: string; side: Side }, now: Date = new Date()): Promise<WaitingCardRead[]> {
  const rows = (readData(
    await db
      .from("rahat_cards")
      .select(`${CARD_COLUMNS}, chat_id, created_at`)
      .eq("school_id", where.schoolId)
      .eq("side", where.side)
      .eq("status", "waiting")
      .gt("expires_at", now.toISOString())
      .order("created_at", { ascending: false }),
  ) ?? []) as (CardRow & { chat_id: string | null; created_at: string })[];
  const chatIds = [...new Set(rows.map((r) => r.chat_id).filter((id): id is string => id !== null))];
  const [chats, cards] = await Promise.all([
    chatIds.length === 0 ? [] : db.from("rahat_chats").select("id, title").in("id", chatIds).then((read) => readData(read) ?? []),
    // Waiting cards carry no change yet; this adds when a card was prepared while the person was away.
    withChanges(db, rows, now),
  ]);
  const titles = new Map(chats.map((c) => [c.id, c.title] as const));
  return rows.map((r, i) => {
    const title = r.chat_id ? titles.get(r.chat_id) : undefined;
    return { card: cards[i]!, chat: r.chat_id && title !== undefined ? { id: r.chat_id, title } : null, createdAt: r.created_at };
  });
}

/** The most changes "What Rahat did for you" lists. */
export const DONE_MAX = 200;

/**
 * The changes Rahat carried out for the person at this school and side, the
 * newest first, for "What Rahat did for you" and the home page's opening
 * line (pull request 8c): only their own (a change step is read through its
 * question's rule, rahat_steps_own), kept as long as the chat it was asked
 * in. A failed read throws.
 */
export async function readDoneChanges(db: ServerSupabase, where: { schoolId: string; side: Side }): Promise<DoneChange[]> {
  const steps =
    readData(
      await db
        .from("rahat_steps")
        .select("id, run_id, tool, summary, done_at, undo_outcome, cannot_undo")
        .eq("school_id", where.schoolId)
        .eq("does", "change")
        .order("done_at", { ascending: false })
        .limit(DONE_MAX),
    ) ?? [];
  if (steps.length === 0) return [];
  // Each step's question, for its side and its chat.
  const runs = readData(await db.from("rahat_runs").select("id, side, chat_id").in("id", [...new Set(steps.map((s) => s.run_id))])) ?? [];
  const runOf = new Map(runs.filter((r) => r.side === where.side).map((r) => [r.id, r] as const));
  const mine = steps.filter((s) => runOf.has(s.run_id) && s.summary);
  const chatIds = [...new Set(mine.map((s) => runOf.get(s.run_id)!.chat_id).filter((id): id is string => id !== null))];
  const chats = chatIds.length === 0 ? [] : (readData(await db.from("rahat_chats").select("id, title").in("id", chatIds)) ?? []);
  const titles = new Map(chats.map((c) => [c.id, c.title] as const));
  return mine.map((s) => {
    const chatId = runOf.get(s.run_id)!.chat_id;
    const title = chatId === null ? undefined : titles.get(chatId);
    return {
      stepId: s.id,
      tool: s.tool,
      summary: s.summary!,
      doneAt: s.done_at,
      undo: s.undo_outcome === "undone" || s.undo_outcome === "changed_since" ? s.undo_outcome : null,
      cannotUndo: s.cannot_undo,
      chat: chatId === null || title === undefined ? null : { id: chatId, title },
    };
  });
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
