import { createRateLimiter } from "@/lib/rate-limit";
import { finishFamilyCopy } from "@/lib/documents/signing/family";
import { FAMILY_COULDNT, familyOutcome, familyRequest } from "@/lib/documents/signing/family-routes";

export const runtime = "nodejs";
// Finishing prints the copy's certificate of completion with headless
// Chromium, tried twice on a cold start, so the route keeps Vercel's default
// of five minutes, as the Calendar page states it.
export const maxDuration = 300;

const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * POST /api/parent/notices/[noticeId]/sign/finish — body { studentId }. The
 * parent's Finish when every signature on their family's copy is in but the
 * last step failed: the certificate of completion is appended and the copy
 * finished (lib/documents/signing/family.ts, finishFamilyCopy). Pressing it
 * when the copy is finished already changes nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const r = await familyRequest(req, params, limiter);
  if (!r.ok) return r.response;
  const outcome = await finishFamilyCopy(
    r.session.supabase,
    { noticeId: r.noticeId, studentId: r.studentId, userId: r.session.user.id },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, limiter);
}
