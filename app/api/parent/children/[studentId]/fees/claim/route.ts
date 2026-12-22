import { amountPaise, CLAIM_REFUSALS, claimLines, FEES_ROUTE_WORDS as words, linesPaise, MAX_PAY_LINES, monthsFrom } from "@/lib/parent/fees";
import { readChildMonths } from "@/lib/parent/fees-read";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A family says it paid a few times a term; a burst is a stuck button.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * POST /api/parent/children/[studentId]/fees/claim — the family's "I've
 * paid" (docs/fees.md, part 6; check 6): { way: "upi" | "bank_transfer",
 * reference: the bank's reference (UTR), paidOn: YYYY-MM-DD, months: the
 * first days of the months paid, amount: what the QR or the panel showed }.
 * It pays every head of those months still owed, for what is still owed of
 * it, as the family's QR or transfer did, and refuses when that no longer
 * comes to the amount the family paid (another guardian paid a month
 * meanwhile), so a claim never records less than was paid. The database
 * checks the rest (fees_claim_payment()) and the payment then waits for the
 * school to confirm. No receipt is made here.
 */
export async function POST(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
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
  const body = await readBody(req);
  const months = monthsFrom(body.months);
  if (!months) return json({ ok: false, error: words.months }, 400);
  const way = body.way === "upi" || body.way === "bank_transfer" ? body.way : null;
  if (!way) return json({ ok: false, error: CLAIM_REFUSALS.fees_pay_way }, 400);
  const reference = typeof body.reference === "string" ? body.reference : "";
  const paidOn = typeof body.paidOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.paidOn) ? body.paidOn : null;
  if (!paidOn) return json({ ok: false, error: CLAIM_REFUSALS.fees_pay_day }, 400);
  const amount = amountPaise(body.amount);
  if (amount === null) return json({ ok: false, error: words.changed }, 400);

  const read = await readChildMonths(session.supabase, studentId);
  if (read.kind === "not_yours") return json({ ok: false, error: words.notYours }, 404);
  if (read.kind === "off") return json({ ok: false, error: CLAIM_REFUSALS.fees_pay_off }, 409);
  if (read.kind === "failed") return failed(session.user.id, read.error);
  const lines = claimLines(read.rows, months);
  if (!lines || linesPaise(lines) !== amount) return json({ ok: false, error: words.changed }, 409);
  if (lines.length > MAX_PAY_LINES) return json({ ok: false, error: words.tooMany }, 409);

  const { data, error } = await session.supabase.rpc("fees_claim_payment", {
    p_school: read.schoolId,
    p_student: studentId,
    p_session: read.sessionId,
    p_way: way,
    p_reference: reference,
    p_paid_on: paidOn,
    p_lines: lines,
  });
  if (error) {
    const refusal = error.hint ? CLAIM_REFUSALS[error.hint] : undefined;
    if (refusal) return json({ ok: false, error: refusal }, 409);
    return failed(session.user.id, error);
  }
  const made = (data ?? [])[0];
  if (!made) return failed(session.user.id, new Error("fees_claim_payment answered no claim"));
  return json({ ok: true, id: made.claim_id, note: made.note });
}

/** The write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/children/:id/fees/claim] failed:", error);
  return json({ ok: false, error: words.sendFailed }, 502);
}
