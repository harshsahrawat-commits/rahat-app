import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { CLEAR_ALL_MAX } from "@/lib/waiting/clear-all";

export const runtime = "nodejs";

// A parent clears a handful of items in a sitting; this is roomy for that and
// for a retry or two, and small next to a read's.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/parent/cleared — the parent has seen an item, so it leaves their
 * lists for good: Clear on a child marked absent today, a notice with no
 * deadline, a piece of homework or an item of "For your information"
 * (lib/parent/waiting.ts), or Clear all beside their heading. The parent
 * side's twin of the staff side's clearItem and clearItems
 * (app/actions/cleared-items.ts).
 *
 * Body: `{ schoolId, key }`, the item's school and key as GET
 * /api/parent/waiting gave them; or `{ items: [{ schoolId, key }, …] }` for
 * Clear all, at most CLEAR_ALL_MAX of them, kept together or not at all. The
 * write is a row of cleared_items for each, which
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
  const all = arrayField(body, "items");
  const rows = (all ?? [body]).map((item) => ({ school_id: stringField(item, "schoolId"), item_key: stringField(item, "key") }));
  if (rows.length < 1 || rows.length > CLEAR_ALL_MAX || rows.some((r) => !isUuid(r.school_id) || !validKey(r.item_key))) {
    return json({ ok: false, error: all ? "Couldn't clear them. Reload the page and try again." : "Couldn't clear that item. Reload the page and try again." }, 400);
  }

  // The person is the row's owner by default (user_id = auth.uid()). Among
  // several, one already cleared is passed over, so it never stops the rest.
  const cleared = session.supabase.from("cleared_items");
  const { error } = all
    ? await cleared.upsert(rows, { onConflict: "user_id,school_id,item_key", ignoreDuplicates: true })
    : await cleared.insert(rows[0]!);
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

/** The body's list under this name; null when it names no such list, so the body itself is the one item. */
function arrayField(body: unknown, key: string): unknown[] | null {
  if (typeof body !== "object" || body === null || !(key in body)) return null;
  const value = (body as Record<string, unknown>)[key];
  return Array.isArray(value) ? value : [];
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
