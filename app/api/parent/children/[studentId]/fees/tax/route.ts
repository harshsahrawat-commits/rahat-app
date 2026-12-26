import { todayInIndia } from "@/lib/attendance/register";
import { feePrintDeps } from "@/lib/fees/print-deps";
import { taxYearFrom } from "@/lib/fees/tax";
import { makeTaxCertificate } from "@/lib/fees/tax-certificate";
import { FEES_ROUTE_WORDS as words, TAX_REFUSALS } from "@/lib/parent/fees";
import { readOwnChild, readTaxYears } from "@/lib/parent/fees-read";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";
// A certificate prints here (next.config.ts gives this route the printer).
export const maxDuration = 300;

const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
// A family needs one a year; a burst is a stuck button, and each may print.
const makes = createRateLimiter({ windowMs: 60_000, max: 6 });

type Params = { params: Promise<{ studentId: string }> };

function tooMany(retryAfterMs: number) {
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(Math.max(1, Math.ceil(retryAfterMs / 1000))) });
}

/**
 * GET /api/parent/children/[studentId]/fees/tax — the child's years for the
 * fee certificate for income tax (docs/fees.md, part 9), the newest first:
 * whether one can be made, is ready, or waits for the school to say which of
 * its fees count. No years when the school keeps fees off. 404 for a child
 * who is not the caller's own, as every child endpoint answers.
 */
export async function GET(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);
  const read = await readTaxYears(session.supabase, studentId);
  if (read.kind === "not_yours") return json({ ok: false, error: words.notYours }, 404);
  if (read.kind === "failed") {
    reads.forget(session.user.id);
    console.error("[parent/children/:id/fees/tax] read failed:", read.error);
    return json({ ok: false, error: words.failed }, 502);
  }
  return json({ ok: true, today: todayInIndia(), years: read.kind === "off" ? [] : read.years });
}

/**
 * POST { year: 2026 } — gives the certificate for 1 April 2026 to 31 March
 * 2027: the one that is still right, or a new one numbered, printed and shown
 * to the family (lib/fees/tax-certificate.ts). The app then downloads it as
 * any other of the child's documents (../../documents/[issueId]/pdf).
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = makes.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);
  const year = taxYearFrom((await readBody(req)).year);
  if (year === null) return json({ ok: false, error: TAX_REFUSALS.nothing }, 400);

  const child = await readOwnChild(session.supabase, studentId);
  if (child.kind === "not_yours") return json({ ok: false, error: words.notYours }, 404);
  if (child.kind === "failed") {
    makes.forget(session.user.id);
    console.error("[parent/children/:id/fees/tax] read failed:", child.error);
    return json({ ok: false, error: words.failed }, 502);
  }
  const made = await makeTaxCertificate(session.supabase, feePrintDeps, {
    schoolId: child.schoolId,
    userId: session.user.id,
    studentId,
    year,
  });
  if (!made.ok) return json({ ok: false, error: TAX_REFUSALS[made.error] }, made.error === "try_again" ? 502 : 409);
  if (made.print !== "printed") return json({ ok: false, error: TAX_REFUSALS[made.print] }, 502);
  return json({ ok: true, id: made.id, number: made.number });
}
