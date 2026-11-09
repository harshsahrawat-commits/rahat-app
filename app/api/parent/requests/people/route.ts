import { createRateLimiter } from "@/lib/rate-limit";
import { isId, REQUEST_WORDS } from "@/lib/requests/compose";
import { parentJson as json, readFamily } from "@/lib/requests/family";
import { readRequestPeople } from "@/lib/requests/read";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Asked as the parent opens "New message" for a child.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const words = REQUEST_WORDS.errors;
const NOT_YOURS = "That child isn't one of yours on Rahat.";

/**
 * GET /api/parent/requests/people?child=<id> — who a parent may write to
 * about one of their children, in the picker's order (capability 3, R3;
 * request_people(), migration 20261110150000): the child's Class teachers
 * and subject teachers first, then the office and the principal, then every
 * other member of staff unless the school's admin chose "child_staff". Each
 * row says how the person is reached ("Class teacher of 3-A", "English
 * teacher"); the office has no label. Nobody is offered a leaver, a child or
 * the parent themselves.
 *
 * A child who is not the parent's confirmed child answers the same 404 as a
 * made-up id. A failed read is a 502, never an empty list.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const childId = new URL(req.url).searchParams.get("child") ?? "";
  if (!isId(childId)) return json({ ok: false, error: NOT_YOURS }, 404);

  const family = await readFamily(session.supabase);
  if (!family.ok) return failed(session.user.id, family.error);
  const child = family.children.find((c) => c.id.toLowerCase() === childId.toLowerCase());
  if (!child) return json({ ok: false, error: NOT_YOURS }, 404);

  try {
    const people = await readRequestPeople(session.supabase, child.schoolId, "parent", child.id);
    return json({ ok: true, people });
  } catch (e) {
    return failed(session.user.id, e);
  }
}

/** A read failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/requests/people] failed:", error);
  return json({ ok: false, error: words.tryAgain }, 502);
}
