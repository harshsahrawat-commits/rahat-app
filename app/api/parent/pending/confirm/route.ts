import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// A family confirms once per child, plus retries. Small on purpose: this is the
// one write a parent holds, so the ceiling is set by what a real family does in
// a sitting rather than by what a screen might poll.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

/** The only refusal this endpoint has. */
const REFUSAL = "That child isn't waiting for your confirmation.";

/**
 * POST /api/parent/pending/confirm — the parent's yes.
 *
 * Body: `{ schoolId, studentId }`. The write itself is
 * `parent_confirm_child()` (migration 20260806120000), which is self-scoped to
 * `auth.uid()` and stamps one pending link of the caller's OWN guardian row.
 * Nothing is re-checked here: the security boundary is the function plus the
 * authorship trigger under it, and a second copy of that rule in TypeScript
 * would be free to drift from the one that actually holds.
 *
 * ONE ANSWER FOR EVERY NO. A child the caller doesn't guard, one already
 * confirmed, one already denied, a made-up id and a malformed id all come back
 * as the same 404. A 403 — or a different message for a real id — would make
 * this a membership oracle over the register: anyone could probe ids and learn
 * which are real students. The single-child endpoint answers the same way for
 * the same reason.
 */
export async function POST(req: Request) {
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

  const body = await readJson(req);
  const schoolId = stringField(body, "schoolId");
  const studentId = stringField(body, "studentId");

  // Validated before any call. A non-uuid would make PostgREST raise on the
  // cast, and the raise is a different answer than a stranger's id gets — so
  // it is refused here, identically and early.
  if (!isUuid(schoolId) || !isUuid(studentId)) {
    return json({ ok: false, error: REFUSAL }, 404);
  }

  const { data, error } = await session.supabase.rpc("parent_confirm_child", {
    sch: schoolId,
    stu: studentId,
  });

  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/pending/confirm] write failed:", error);
    return json({ ok: false, error: "Couldn't save that right now. Try again in a moment." }, 502);
  }

  if (!data) {
    return json({ ok: false, error: REFUSAL }, 404);
  }

  return json({ ok: true });
}

/** A body that isn't JSON is a client that sent nothing usable — treated as an
 *  absent field, which lands on the same refusal as a malformed id. */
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
