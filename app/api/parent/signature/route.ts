import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { readFamilyPhotos, saveFamilyPhoto } from "@/lib/documents/signing/family-photo";
import { familyPhotoRequest } from "@/lib/documents/signing/family-photo-routes";
import { FAMILY_COULDNT, familyJson, familyOutcome } from "@/lib/documents/signing/family-routes";

export const runtime = "nodejs";

const reads = createRateLimiter({ windowMs: 60_000, max: 30 });
const saves = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * GET /api/parent/signature — the parent's photo of their handwritten
 * signature at each school their children are at (the signing tail's S6),
 * for My details: { schools: [{ schoolId, schoolName, url }] }, the url a
 * ten-minute link to their own photo, or null when they keep none there.
 * Their own reads decide (lib/documents/signing/family-photo.ts).
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return familyJson({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) {
    return familyJson({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }
  try {
    return familyJson({ ok: true, schools: await readFamilyPhotos(session.supabase) });
  } catch (error) {
    reads.forget(session.user.id);
    console.error("[parent/signature] read failed:", error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
}

/**
 * POST /api/parent/signature — body { schoolId, fileId, type }. Keeps the
 * photo the parent just sent with the link from POST ./link as their
 * signature at that school: Rahat's server checks the stored bytes and
 * fingerprints them, and the database records and keeps the file as theirs.
 * Refusals come back in words with a 409; Rahat's own failure is a 502.
 */
export async function POST(req: Request) {
  const r = await familyPhotoRequest(req, saves);
  if (!r.ok) return r.response;
  const outcome = await saveFamilyPhoto(
    r.session.supabase,
    { schoolId: r.schoolId, userId: r.session.user.id, fileId: r.body.fileId, type: r.body.type },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, saves);
}
