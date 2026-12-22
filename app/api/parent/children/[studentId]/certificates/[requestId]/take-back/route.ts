import { FAMILY_CERTIFICATE_WORDS } from "@/lib/documents/family-certificates";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A tap on one request; a family takes back few.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = FAMILY_CERTIFICATE_WORDS.errors;

/**
 * POST /api/parent/children/[studentId]/certificates/[requestId]/take-back —
 * a parent takes back the family's request for a certificate, until the
 * school answers it (the office plan's A3; docs/documents.md).
 *
 * The request must be one of this child's as the parent reads them
 * (parent_child_certificate_requests()), so another child's and a made-up id
 * are the same 404. take_back_certificate_request() checks the parent again;
 * taking back twice changes nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ studentId: string; requestId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { studentId, requestId } = await params;
  const unknown = () => json({ ok: false, error: words.notYours }, 404);
  if (!isId(studentId) || !isId(requestId)) return unknown();

  const mine = await session.supabase.rpc("parent_child_certificate_requests", { stu: studentId });
  if (mine.error) return failed(session.user.id, mine.error, "read");
  if (!(mine.data ?? []).some((row) => row.id.toLowerCase() === requestId.toLowerCase())) return unknown();

  const { error } = await session.supabase.rpc("take_back_certificate_request", { p_request: requestId.toLowerCase() });
  if (error) {
    if (error.hint === "certificate_not_yours") return unknown();
    if (error.hint === "certificate_closed") return json({ ok: false, error: words.closed }, 409);
    return failed(session.user.id, error, "take back");
  }
  return json({ ok: true });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  limiter.forget(userId);
  console.error(`[parent/children/:id/certificates/:id/take-back] ${what} failed:`, error);
  return json({ ok: false, error: words.failed }, 502);
}
