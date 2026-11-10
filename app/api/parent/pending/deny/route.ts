import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// A denial is a once-per-school act. The tightest ceiling on the parent
// surface, because nothing legitimate repeats it.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * The single answer a denial ever gives. The answer is recorded, shows on the
 * child's record and the application's page, and reaches whoever admits
 * children in "Waiting for you" until the email is put right
 * (lib/waiting/not-their-child.ts; requests, R9; #3). It is the same answer
 * when there was nothing to deny (below): only someone the school linked to a
 * family reaches this screen in the parent app, and a different answer for
 * anyone else would tell them whether a family exists there.
 */
const MESSAGE = "Done. Nothing about this family is visible to you. The school's office will see your answer and check the email they hold.";

/**
 * POST /api/parent/pending/deny — the parent's no.
 *
 * Body: `{ schoolId }`. A "no" at any stage kills the whole INVITATION at that
 * school, not one child of it (founder ruling, 2026-08-05): the person
 * answering is saying "this is not my family", which cannot be true of one
 * sibling and false of another. So the argument is the school, and
 * `parent_deny_links()` stamps every link of the caller's own guardian row
 * there. It stops at the school boundary — a family with children at two Rahat
 * schools keeps the other one.
 *
 * QUIET BY DESIGN. Whether links were stamped or there were none, the answer
 * is identical, including for a school id the caller has no connection to. A
 * distinguishable "nothing to deny" would turn this into a way to ask whether
 * a family exists at a school, from any signed-in account. The one thing that
 * is NOT quiet is a failed write: telling a parent it is done when the denial
 * did not land would be a lie, so that is a plain 502.
 *
 * The denial does not sever the login — that stays the school's act, through
 * the privileged path, when they correct the address.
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

  const schoolId = stringField(await readJson(req), "schoolId");

  // A malformed id can match no school, so it is answered exactly as a school
  // with nothing to deny is — the same shape, without a database call.
  if (!isUuid(schoolId)) {
    return json({ ok: true, message: MESSAGE });
  }

  const { error } = await session.supabase.rpc("parent_deny_links", { sch: schoolId });

  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/pending/deny] write failed:", error);
    return json({ ok: false, error: "Couldn't save that right now. Try again in a moment." }, 502);
  }

  // The function's boolean is deliberately not surfaced: true and false are
  // the same answer to the parent, and telling them apart is the oracle.
  return json({ ok: true, message: MESSAGE });
}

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
