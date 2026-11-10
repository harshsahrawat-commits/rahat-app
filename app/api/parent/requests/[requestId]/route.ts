import { createRateLimiter } from "@/lib/rate-limit";
import { checkBody, checkDecline, isChoice, isId, refusalFor, REQUEST_WORDS } from "@/lib/requests/compose";
import { familyMe, familyQuietLine, parentJson as json, readBody, readFamily } from "@/lib/requests/family";
import { readConversation } from "@/lib/requests/read";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const writes = createRateLimiter({ windowMs: 60_000, max: 20 });

const words = REQUEST_WORDS.errors;
const NOT_YOURS = REQUEST_WORDS.notYours;

/** What a parent may do on a conversation; the three that take only its id, and the database step for each. */
const STEPS = {
  done: "mark_request_done",
  withdraw: "withdraw_request",
  accept: "accept_request",
} as const;
type Step = keyof typeof STEPS | "reply" | "decline";
const isStep = (value: unknown): value is Step =>
  value === "reply" || value === "decline" || (typeof value === "string" && Object.hasOwn(STEPS, value));

/**
 * GET /api/parent/requests/[requestId] — one of the family's conversations
 * with the school, its messages in order, Rahat's own lines among them ("The
 * register for that day was taken, so Rahat closed this."), and which side
 * the family is on (capability 3, R3; migration 20261110150000). Each
 * message says whether this parent wrote it (`mine`), so a screen can say
 * "You" for them and the other parent's name for theirs. With `?sent=1`,
 * just after the family sent it, the answer carries the quiet-hours line
 * when it went inside them (`quiet`, lib/requests/family.ts; R5). A
 * conversation that isn't the family's answers the same 404 as a made-up id.
 *
 * POST /api/parent/requests/[requestId] — the family's step on it, as one of
 * its confirmed parents. Body: `{ action, ... }`:
 *   - `reply`: `{ messageKey, body, choice? }`, either side writes again
 *     while it is open; the same key writes once; `choice` is a button's
 *     code when a button was pressed;
 *   - `done`: either side closes it;
 *   - `withdraw`: the family takes back a request it sent;
 *   - `decline`: `{ reason, words? }`, the family declines one the school
 *     sent, with one of the short reasons and words for "Other";
 *   - `accept`: "I'll do it", on something to do.
 * The database checks the family is that side and the conversation is open.
 */
export async function GET(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { requestId } = await params;
  if (!isId(requestId)) return json({ ok: false, error: NOT_YOURS }, 404);

  const family = await readFamily(session.supabase);
  if (!family.ok) return failed(reads, session.user.id, family.error, "read");
  try {
    const conversation = await readConversation(session.supabase, requestId, familyMe(family.children));
    if (!conversation) return json({ ok: false, error: NOT_YOURS }, 404);
    const r = conversation.request;
    const justSent = new URL(req.url).searchParams.get("sent") === "1" && r.side === "asker" && r.state === "open" && conversation.messages.length === 1;
    const quiet = justSent ? await familyQuietLine(session.supabase, r.schoolId, new Date(r.sentAt), r.recipient?.name ?? "The office") : null;
    const messages = conversation.messages.map((m) => ({ ...m, mine: m.authorUserId !== null && m.authorUserId === session.user.id }));
    return json({ ok: true, request: r, messages, quiet });
  } catch (e) {
    return failed(reads, session.user.id, e, "read");
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const limit = writes.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { requestId } = await params;
  if (!isId(requestId)) return json({ ok: false, error: NOT_YOURS }, 404);
  const body = await readBody(req);
  if (!isStep(body.action)) return json({ ok: false, error: words.tryAgain }, 400);
  const step = body.action;

  const db = session.supabase;
  let done: { error: { code?: string; hint?: string | null; message?: string } | null };
  if (step === "reply") {
    const checked = checkBody(body.body);
    if (!checked.ok) return json({ ok: false, error: checked.error, field: "body" }, 400);
    const choice = body.choice ?? null;
    const messageKey = body.messageKey;
    if (!isId(messageKey) || (choice !== null && !isChoice(choice))) return json({ ok: false, error: words.tryAgain }, 400);
    done = await db.rpc("reply_to_request", { p_request_id: requestId, p_message_key: messageKey, p_body: checked.body, ...(choice ? { p_choice: choice } : {}) });
  } else if (step === "decline") {
    const checked = checkDecline(body.reason, body.words ?? null);
    if (!checked.ok) return json({ ok: false, error: checked.error }, 400);
    done = await db.rpc("decline_request", { p_request_id: requestId, p_reason: checked.reason, ...(checked.words ? { p_words: checked.words } : {}) });
  } else {
    done = await db.rpc(STEPS[step], { p_request_id: requestId });
  }

  const { error } = done;
  if (error) {
    if (error.hint === "request_not_yours" || error.code === "42501") return json({ ok: false, error: NOT_YOURS }, 404);
    const said = refusalFor(error.hint);
    if (said) return json({ ok: false, error: said.error }, error.hint === "request_body" || error.hint === "request_decline_reason" ? 400 : 409);
    return failed(writes, session.user.id, error, step);
  }
  return json({ ok: true });
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(limiter: ReturnType<typeof createRateLimiter>, userId: string, error: unknown, what: string) {
  limiter.forget(userId);
  console.error(`[parent/requests/:id] ${what} failed:`, error);
  return json({ ok: false, error: words.tryAgain }, 502);
}
