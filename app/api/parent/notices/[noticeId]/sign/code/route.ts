import { createRateLimiter } from "@/lib/rate-limit";
import { requestFamilyCode } from "@/lib/documents/signing/family";
import { FAMILY_COULDNT, familyOutcome, familyRequest } from "@/lib/documents/signing/family-routes";

export const runtime = "nodejs";

// The database allows one code a minute and five an hour for a person; this
// only keeps a stuck button from knocking on it.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * POST /api/parent/notices/[noticeId]/sign/code — body { studentId }. A
 * parent asks for the six-digit code to sign the form the notice carries, for
 * one of their children (the signing tail's S4; docs/documents.md, section
 * 4, "A form families sign"): their family's signed copy is started and the code is emailed to
 * the family's contact email when they set one, else the address they sign
 * in with (the families plan, reading 5; lib/documents/signing/family.ts,
 * requestFamilyCode). The answer names the address, never the code.
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const r = await familyRequest(req, params, limiter);
  if (!r.ok) return r.response;
  const outcome = await requestFamilyCode(
    r.session.supabase,
    { noticeId: r.noticeId, studentId: r.studentId, userId: r.session.user.id, email: r.session.user.email ?? null },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, limiter);
}
