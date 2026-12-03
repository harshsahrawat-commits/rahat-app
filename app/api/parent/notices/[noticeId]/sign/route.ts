import { getClientIp } from "@/lib/client-ip";
import { createRateLimiter } from "@/lib/rate-limit";
import { signFamilyCopy } from "@/lib/documents/signing/family";
import { FAMILY_COULDNT, familyOutcome, familyRequest } from "@/lib/documents/signing/family-routes";

export const runtime = "nodejs";
// Each signature prints its stamp (and, the first time, the family's
// signatures page) with headless Chromium, and the last one also prints the
// certificate of completion, each print tried twice on a cold start, so the
// route keeps Vercel's default of five minutes, as the Calendar page states it.
export const maxDuration = 300;

// A signature is a handful of presses; a wrong code is limited by the code's
// own five tries.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

/**
 * POST /api/parent/notices/[noticeId]/sign — body { studentId, answer
 * ("consent" or "no_consent"), typedName, code, useImage }. One parent's
 * signature on their family's copy of the form the notice carries, for one
 * child (the signing tail's S4; docs/documents.md, section 4, "A form
 * families sign"): the code is checked, the stamp appended to the copy's newest
 * bytes and the signature recorded with the exact words, the answer, the IP
 * address and the device; the last signature the form asks for finishes the
 * copy (lib/documents/signing/family.ts, signFamilyCopy). "I do not give
 * consent" is an answer, never a decline.
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const r = await familyRequest(req, params, limiter);
  if (!r.ok) return r.response;
  const ip = getClientIp(req);
  const outcome = await signFamilyCopy(
    r.session.supabase,
    {
      noticeId: r.noticeId,
      studentId: r.studentId,
      userId: r.session.user.id,
      code: r.body.code,
      typedName: r.body.typedName,
      answer: r.body.answer,
      useImage: r.body.useImage === true,
      ip: ip === "unknown" ? null : ip,
      device: req.headers.get("user-agent"),
    },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, limiter);
}
