import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// A parent clears a handful of items in a sitting; this is roomy for that and
// for a retry or two, and small next to a read's.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/parent/cleared — the parent has seen an item, so it leaves their
 * lists for good: Clear on a child marked absent today, on a notice with no
 * deadline, or on an item of "For your information" (lib/parent/waiting.ts).
 * The parent side's twin of the staff side's clearItem
 * (app/actions/cleared-items.ts).
 *
 * Body: `{ schoolId, key }`, the item's school and key as GET
 * /api/parent/waiting gave them. The write is a row of cleared_items, which
 * each person reads and writes alone, at a school they belong to (migration
 * 20261027120000): a parent with a confirmed link there. A key is only ever
 * the parent's own list, so nothing more is checked here. Clearing the same
 * item twice is no error, and a clear is never undone.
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
  const key = stringField(body, "key");
  if (!isUuid(schoolId) || !validKey(key)) {
    return json({ ok: false, error: "Couldn't clear that item. Reload the page and try again." }, 400);
  }

  // The person is the row's owner by default (user_id = auth.uid()).
  const { error } = await session.supabase.from("cleared_items").insert({ school_id: schoolId, item_key: key });
  // 23505: already cleared, perhaps in another tab or on the phone.
  if (error && error.code !== "23505") {
    if (error.code === "42501") {
      return json({ ok: false, error: "This isn't a school your children are at." }, 403);
    }
    limiter.forget(session.user.id);
    console.error("[parent/cleared] write failed:", error);
    return json({ ok: false, error: "Couldn't save that right now. Try again in a moment." }, 502);
  }
  return json({ ok: true });
}

/** The shape cleared_items accepts (cleared_items_key_check): 1 to 200 characters, no spaces. */
function validKey(key: string): boolean {
  return key.length >= 1 && key.length <= 200 && !/\s/.test(key);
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
