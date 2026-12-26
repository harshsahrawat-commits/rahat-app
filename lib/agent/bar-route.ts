/**
 * What the Rahat bar's two routes share (app/api/rahat for staff,
 * app/api/parent/rahat for parents): reading a question from the request,
 * the checks that come before anything runs, the rate limit, and the answer
 * streamed back as lines of JSON (wire.ts). Each also reads a chat back for
 * the panel beside the page and the Your chats page (its /chat route, pull
 * request 6), and lists the person's chats there (its /chats route, pull
 * request 7); the staff side also lists the cards waiting for the person
 * (its /cards route, pull request 8b) and what Rahat did for them (its
 * /done route, pull request 8c).
 */

import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { BAR_WORDS, MAX_WORDS } from "./bar-words";
import { listChats, readChat, readDoneChanges, readWaitingCards } from "./chat-read";
import type { Side } from "./records";
import type { SocketEvent } from "./socket";
import { eventStream, WIRE_TYPE } from "./wire";

/** A question as the bar sends it, checked; `body` keeps the rest for the route's own fields. */
export type Question = {
  words: string;
  chatId: string | null;
  place: string | null;
  requestKey: string;
  /** The bar says so when no word of the question was spoken: `spoken: "no"`. Anything else counts as spoken (#1550). */
  typed: boolean;
  /** The request Rahat last answered with "Which Section?" in this bar (lib/agent/pages.ts, #1583); null when none. */
  after: string | null;
  body: Record<string, unknown>;
};

// A person asks a question every few seconds at most; roomy for that and a
// retry or two, and a stop on a page or a script asking in a loop. One limit
// across both sides, by the person.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

/** The longest request the bar sends back after Rahat's "Which Section?". */
const MAX_AFTER = 300;

/** The page the question was asked from, as the browser names it: a path, kept short. */
function placeFrom(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("/") && value.length <= 300 ? value : null;
}

/** The question in the request, or the answer that says why not (400). */
export async function questionFrom(req: Request): Promise<{ ok: true; question: Question } | { ok: false; response: NextResponse }> {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    body = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  const words = typeof body.words === "string" ? body.words : "";
  const chatId = body.chatId === undefined || body.chatId === null || body.chatId === "" ? null : body.chatId;
  if (!isUuid(body.requestKey) || (chatId !== null && !isUuid(chatId))) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.unreachable }, 400) };
  if (words.trim().length === 0) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.refused.empty }, 400) };
  if (words.trim().length > MAX_WORDS) return { ok: false, response: barJson({ ok: false, error: BAR_WORDS.refused.too_long }, 400) };
  // Only a short request is ever asked about (pages.ts reads eight words at most), so anything longer is set aside.
  const after = typeof body.after === "string" && body.after.trim().length > 0 && body.after.length <= MAX_AFTER ? body.after : null;
  return { ok: true, question: { words, chatId: chatId as string | null, place: placeFrom(body.place), requestKey: body.requestKey, typed: body.spoken === "no", after, body } };
}

/** Null when the person may ask now; otherwise the 429 that says to wait. */
export function overLimit(userId: string): NextResponse | null {
  const limit = limiter.check(userId);
  if (limit.ok) return null;
  return barJson({ ok: false, error: BAR_WORDS.tooMany }, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
}

/** The socket's events as the response: lines of JSON as they happen, never cached. */
export function streamed(events: AsyncGenerator<SocketEvent>): Response {
  return new Response(eventStream(events, (error) => console.error("[rahat] the answer broke off:", error)), {
    headers: { "Content-Type": WIRE_TYPE, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}

/**
 * A chat read back for the panel: the chat (200), the words that say it has
 * gone (404: the clock cleared it, or it is not the person's here), or that
 * Rahat could not be reached (502). Reading back is not asking, so it does
 * not count against the limit.
 */
export async function chatAnswer(db: Parameters<typeof readChat>[0], where: { schoolId: string | null; side: Side }, chatId: string): Promise<NextResponse> {
  try {
    const chat = await readChat(db, where, chatId);
    if (!chat) return barJson({ ok: false, error: BAR_WORDS.refused.no_chat }, 404);
    return barJson({ ok: true, chat }, 200);
  } catch (error) {
    console.error("[rahat] a chat could not be read back:", error);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}

/** The longest search the Your chats page takes. */
const MAX_SEARCH = 200;

/** The person's chats for the Your chats page (200), or that Rahat could not be reached (502); a search too long is refused (400). */
export async function chatsAnswer(db: Parameters<typeof listChats>[0], where: { schoolId: string | null; side: Side }, search: string | null): Promise<NextResponse> {
  if (search !== null && search.length > MAX_SEARCH) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);
  try {
    return barJson({ ok: true, chats: await listChats(db, where, search) }, 200);
  } catch (error) {
    console.error("[rahat] the chats could not be listed:", error);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}

/** The cards waiting for the person, the newest first, each with its chat (200), or that Rahat could not be reached (502). */
export async function cardsAnswer(db: Parameters<typeof readWaitingCards>[0], where: { schoolId: string; side: Side }): Promise<NextResponse> {
  try {
    const cards = await readWaitingCards(db, where);
    return barJson({ ok: true, cards: cards.map(({ card, chat }) => ({ card, chat })) }, 200);
  } catch (error) {
    console.error("[rahat] the waiting cards could not be read:", error);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}

/** What Rahat did for the person, the newest first (200), or that Rahat could not be reached (502). */
export async function doneAnswer(db: Parameters<typeof readDoneChanges>[0], where: { schoolId: string; side: Side }): Promise<NextResponse> {
  try {
    return barJson({ ok: true, changes: await readDoneChanges(db, where) }, 200);
  } catch (error) {
    console.error("[rahat] what Rahat did could not be read:", error);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}

/** A refusal in words, private and never cached. */
export function barJson(body: unknown, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
