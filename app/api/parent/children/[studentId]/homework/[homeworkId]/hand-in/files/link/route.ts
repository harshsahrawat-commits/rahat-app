import { FAMILY_COULDNT, familyOutcome } from "@/lib/documents/signing/family-routes";
import { handInRequest, type HandInParams } from "@/lib/homework/family-request";
import { handInFileLink } from "@/lib/homework/hand-in";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Up to five for a piece, and a family may hand in several pieces in one sitting.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/parent/children/[studentId]/homework/[homeworkId]/hand-in/files/link
 * — body { type, size }: a one-time address the parent's browser or phone
 * sends one photo (JPEG or PNG) or PDF of up to 10 MB to with a plain PUT,
 * straight to where files come up (arriving/); POST hand-in/files then checks
 * it and keeps it in the parent's own upload folder. Given only while the piece
 * is on the child's page and the school takes homework online too.
 */
export async function POST(req: Request, ctx: HandInParams) {
  const r = await handInRequest(req, ctx, limiter);
  if (!r.ok) return r.response;
  return familyOutcome(await handInFileLink(r.session.supabase, r.piece, { type: r.body.type, size: r.body.size }, FAMILY_COULDNT), r.session, limiter);
}
