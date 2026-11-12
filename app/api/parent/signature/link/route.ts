import { createRateLimiter } from "@/lib/rate-limit";
import { familyPhotoLink } from "@/lib/documents/signing/family-photo";
import { familyPhotoRequest } from "@/lib/documents/signing/family-photo-routes";
import { FAMILY_COULDNT, familyOutcome } from "@/lib/documents/signing/family-routes";

export const runtime = "nodejs";

// A parent keeps one photo at a time; this only keeps a stuck button from
// asking for links over and over.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * POST /api/parent/signature/link — body { schoolId, type, size }. A
 * one-time link to upload a photo of the parent's handwritten signature (a
 * PNG or JPEG of up to 5 MB) into their own folder at one of their children's
 * schools (the signing tail's S6), then kept with POST ../signature. The
 * parent's own read decides whether the school is theirs
 * (lib/documents/signing/family-photo.ts).
 */
export async function POST(req: Request) {
  const r = await familyPhotoRequest(req, limiter);
  if (!r.ok) return r.response;
  const outcome = await familyPhotoLink(
    r.session.supabase,
    { schoolId: r.schoolId, userId: r.session.user.id, type: r.body.type, size: r.body.size },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, limiter);
}
