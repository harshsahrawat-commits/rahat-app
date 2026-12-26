import { createRateLimiter } from "@/lib/rate-limit";
import { familyFileLink } from "@/lib/documents/signing/family-files";
import { FAMILY_COULDNT, familyOutcome, familyRequest } from "@/lib/documents/signing/family-routes";

export const runtime = "nodejs";

// A family uploads one file at a time; this only keeps a stuck button from
// asking for links over and over.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

/**
 * POST /api/parent/notices/[noticeId]/file/link — body { studentId, type,
 * size }. A one-time link to upload the file a notice asks the family for, for
 * one of their children (the signing tail's S6; docs/documents.md, section
 * 4, "A file families upload"): a photo (JPEG or PNG) or a PDF of up to 10 MB, sent straight to
 * where files come up (arriving/) with it, then given with POST ../file, which
 * checks it and keeps it in the parent's own folder. The parent's own read
 * decides whether the notice asks it of them
 * (lib/documents/signing/family-files.ts).
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const r = await familyRequest(req, params, limiter);
  if (!r.ok) return r.response;
  const outcome = await familyFileLink(
    r.session.supabase,
    { noticeId: r.noticeId, studentId: r.studentId, userId: r.session.user.id, type: r.body.type, size: r.body.size },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, limiter);
}
