import { checkCertificateAsk, FAMILY_CERTIFICATE_WORDS, toFamilyCertificateRequests, type CertificateAskProblem } from "@/lib/documents/family-certificates";
import { createRateLimiter } from "@/lib/rate-limit";
import { firstNameOf } from "@/lib/requests/absence";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Their own limiters: reading the part, and asking, which a family does a few times a year.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const askings = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = FAMILY_CERTIFICATE_WORDS.errors;

type Params = { params: Promise<{ studentId: string }> };

/** The field each problem is about, for the form to mark. */
const FIELD: Record<CertificateAskProblem, string> = { name: "certificate", transfer: "certificate", purpose: "purpose" };

/**
 * GET /api/parent/children/[studentId]/certificates — the certificates the
 * family can ask for about their child, by name, and what they asked for so
 * far, newest first, with where each has got to (the office plan's A3;
 * docs/documents.md). Answers `{ ok, certificates, requests }`.
 *
 * The boundary is certificates_a_family_may_ask_for() and
 * parent_child_certificate_requests() (migration 20261223100000): the
 * caller's own child's rows or nothing. A stranger's child and "none asked
 * yet" both answer zero rows, so the read of `students` beside them tells
 * them apart, as the leaving endpoint does.
 */
export async function GET(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);

  const [child, offered, asked] = await Promise.all([
    session.supabase.from("students").select("id").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("certificates_a_family_may_ask_for", { stu: studentId }),
    session.supabase.rpc("parent_child_certificate_requests", { stu: studentId }),
  ]);
  const broken = child.error ?? offered.error ?? asked.error;
  if (broken) {
    reads.forget(session.user.id);
    console.error("[parent/children/:id/certificates] read failed:", broken);
    return json({ ok: false, error: words.failed }, 502);
  }
  if (!child.data) return json({ ok: false, error: words.notYours }, 404);
  return json({ ok: true, certificates: (offered.data ?? []).map((c) => c.name), requests: toFamilyCertificateRequests(asked.data ?? []) });
}

/**
 * POST /api/parent/children/[studentId]/certificates — a parent asks the
 * school for a certificate about their child. Body: `{ requestKey,
 * certificate, purpose }`. ask_for_certificate() checks everything again;
 * the same key asks once.
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = askings.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);
  const body = await readBody(req);
  if (!isId(body.requestKey)) return json({ ok: false, error: words.failed }, 400);
  const checked = checkCertificateAsk({ certificate: body.certificate, purpose: body.purpose });
  if (!checked.ok) return json({ ok: false, error: words[checked.problem], field: FIELD[checked.problem] }, 400);

  // The child, read as the parent may read them: a stranger's child and a made-up id are the same 404.
  const child = await session.supabase.from("students").select("id, school_id, full_name").eq("id", studentId).is("archived_at", null).maybeSingle();
  if (child.error) return failed(session.user.id, child.error, "read");
  if (!child.data) return json({ ok: false, error: words.notYours }, 404);

  const { data, error } = await session.supabase.rpc("ask_for_certificate", {
    p_school: child.data.school_id,
    p_student: child.data.id,
    p_certificate: checked.ask.certificate,
    p_purpose: checked.ask.purpose,
    p_key: String(body.requestKey).toLowerCase(),
  });
  if (error) {
    switch (error.hint) {
      case "certificate_not_yours":
        return json({ ok: false, error: words.notYours }, 404);
      case "certificate_name":
        return json({ ok: false, error: words.name, field: "certificate" }, 409);
      case "certificate_transfer":
        return json({ ok: false, error: words.transfer, field: "certificate" }, 409);
      case "certificate_purpose":
        return json({ ok: false, error: words.purpose, field: "purpose" }, 409);
      // The other parent asked for it since the page opened: stale tells the page to read the part again.
      case "certificate_open":
        return json({ ok: false, error: words.open, field: null, stale: true }, 409);
      case "certificate_too_many":
        return json({ ok: false, error: words.tooMany(firstNameOf(child.data.full_name)), field: null, stale: true }, 409);
    }
    return failed(session.user.id, error, "ask");
  }
  if (!data) return failed(session.user.id, new Error("ask_for_certificate answered no request"), "ask");
  return json({ ok: true, id: data });
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  askings.forget(userId);
  console.error(`[parent/children/:id/certificates] ${what} failed:`, error);
  return json({ ok: false, error: words.failed }, 502);
}
