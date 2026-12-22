import { FAMILY_COULDNT, familyOutcome } from "@/lib/documents/signing/family-routes";
import { handInRequest, type HandInParams } from "@/lib/homework/family-request";
import { handIn } from "@/lib/homework/hand-in";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * POST /api/parent/children/[studentId]/homework/[homeworkId]/hand-in — body
 * { files: [fileId, …] }: hands the child's finished homework in with these
 * photos and PDFs, one to five, each sent first with ./files/link and kept
 * with ./files. Handing in again puts the new list in place of the one before
 * (the owner, 22 December 2026). hand_in_homework() decides, as the parent.
 * Refusals come back in words with a 409; Rahat's own failure is a 502.
 */
export async function POST(req: Request, ctx: HandInParams) {
  const r = await handInRequest(req, ctx, limiter);
  if (!r.ok) return r.response;
  return familyOutcome(await handIn(r.session.supabase, r.piece, r.body.files, FAMILY_COULDNT), r.session, limiter);
}
