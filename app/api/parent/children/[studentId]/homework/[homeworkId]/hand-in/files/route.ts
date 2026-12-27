import { FAMILY_COULDNT, familyOutcome } from "@/lib/documents/signing/family-routes";
import { handInRequest, type HandInParams } from "@/lib/homework/family-request";
import { keepHandInFile } from "@/lib/homework/hand-in";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Up to five for a piece, and a family may hand in several pieces in one sitting.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/parent/children/[studentId]/homework/[homeworkId]/hand-in/files —
 * body { fileId, type, name }: the photo or PDF the parent just sent with the
 * link from ./link is read back, checked and recorded as theirs. The teacher
 * gets it only once it is handed in (POST ../).
 */
export async function POST(req: Request, ctx: HandInParams) {
  const r = await handInRequest(req, ctx, limiter);
  if (!r.ok) return r.response;
  const { fileId, type, name } = r.body;
  return familyOutcome(await keepHandInFile(r.session.supabase, r.piece, { fileId, type, name }, FAMILY_COULDNT), r.session, limiter);
}
