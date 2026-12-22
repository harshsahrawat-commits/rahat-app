import { FEES_ROUTE_WORDS as words, monthsFrom } from "@/lib/parent/fees";
import { readOwnChild } from "@/lib/parent/fees-read";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A family ticks and unticks months while the pay panel is open.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/fees/note?months=2026-12-01,… — the
 * note a family's UPI QR or bank transfer carries for the months it pays
 * (docs/fees.md, part 5): Kabir's admission number and the months, such as
 * NG4127-DEC. The database decides it (fees_pay_note()), so the note in the
 * QR is the one fees_claim_payment() records with the family's "I've paid".
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);
  const months = monthsFrom(new URL(req.url).searchParams.get("months"));
  if (!months) return json({ ok: false, error: words.months }, 400);

  const child = await readOwnChild(session.supabase, studentId);
  if (child.kind === "failed") return failed(session.user.id, child.error);
  if (child.kind === "not_yours") return json({ ok: false, error: words.notYours }, 404);
  const { data, error } = await session.supabase.rpc("fees_pay_note", { s: child.schoolId, stu: studentId, p_months: months });
  if (error) {
    if (error.hint === "fees_not_yours") return json({ ok: false, error: words.notYours }, 404);
    return failed(session.user.id, error);
  }
  if (!data) return failed(session.user.id, new Error("fees_pay_note answered no note"));
  return json({ ok: true, note: data });
}

/** A read failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/children/:id/fees/note] read failed:", error);
  return json({ ok: false, error: words.failed }, 502);
}
