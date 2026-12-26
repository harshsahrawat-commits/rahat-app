import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { REPLY_LIMIT } from "@/lib/notices/compose";
import { PARENT_NOTICE_COPY } from "@/lib/notices/parent-items";
import { CLOSE_WORDS } from "@/lib/notices/closing";

export const runtime = "nodejs";

// A family replies once to a notice; this leaves room for a retry or two.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

const NOT_YOURS = "That notice wasn't sent to your family.";

/**
 * The database's refusals of a reply (reply_to_notice(), migration
 * 20261029180000; a notice its sender closed, 20261223050000), in words.
 */
const REFUSALS: Record<string, string> = {
  notice_reply_closed: "Replies to this notice have closed.",
  notice_already_replied: "Your family has already replied.",
  notice_withdrawn: "This notice was withdrawn.",
  notice_closed: CLOSE_WORDS.errors.familyClosed,
  notice_asks_no_reply: "This notice doesn't ask for a reply.",
  notice_reply_length: PARENT_NOTICE_COPY.page.tooLong,
};

/**
 * POST /api/parent/notices/[noticeId]/reply — a parent answers a notice that
 * asked their child's family for a reply ("Ask for a reply", one child's
 * parents only; docs/build-plan.md, decision 6). The first reply counts for
 * the family, and it marks the notice done for them; replies close seven days
 * after sending, or on the deadline when that is later. The reply reaches the
 * sender on the notice's page and in their "For your information".
 *
 * Body: `{ text }`, 1 to 1,000 characters once trimmed. The child is the one
 * the notice reached in the caller's family, read through parent_notices();
 * reply_to_notice() checks again that the caller is that child's confirmed
 * parent, and holds every other rule. A notice that isn't the family's
 * answers the same 404 as a made-up id.
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const { noticeId } = await params;
  if (!isUuid(noticeId)) {
    return json({ ok: false, error: NOT_YOURS }, 404);
  }

  const text = stringField(await readJson(req), "text").trim();
  if (!text) return json({ ok: false, error: PARENT_NOTICE_COPY.page.empty }, 400);
  if (text.length > REPLY_LIMIT) return json({ ok: false, error: PARENT_NOTICE_COPY.page.tooLong }, 400);

  const sent = await session.supabase.rpc("parent_notices");
  if (sent.error) return failed(session.user.id, sent.error);
  const rows = (sent.data ?? []).filter((r) => r.notice_id.toLowerCase() === noticeId.toLowerCase());
  const row = rows.find((r) => r.reply_text === null) ?? rows[0];
  if (!row) {
    return json({ ok: false, error: NOT_YOURS }, 404);
  }

  const { error } = await session.supabase.rpc("reply_to_notice", {
    p_notice_id: row.notice_id,
    p_student_id: row.student_id,
    p_text: text,
  });
  if (error) {
    if (error.hint === "notice_not_yours" || error.code === "42501") return json({ ok: false, error: NOT_YOURS }, 404);
    const words = error.hint ? REFUSALS[error.hint] : undefined;
    if (words) return json({ ok: false, error: words }, error.hint === "notice_reply_length" ? 400 : 409);
    return failed(session.user.id, error);
  }
  return json({ ok: true });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/notices/:id/reply] failed:", error);
  return json({ ok: false, error: "Couldn't send that right now. Try again in a moment." }, 502);
}

/** A body that isn't JSON is a client that sent nothing usable. */
async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

function stringField(body: unknown, key: string): string {
  if (typeof body !== "object" || body === null) return "";
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
