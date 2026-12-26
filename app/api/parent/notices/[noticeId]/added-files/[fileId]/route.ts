import { refuseFile } from "@/lib/documents/refused-file";
import { serveNoticeFile } from "@/lib/notices/serve-file";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Kept to the pace of a family's other documents.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "That file isn't on a notice to your family now.";

/**
 * GET /api/parent/notices/[noticeId]/added-files/[fileId] — a PDF or photo
 * that came with a notice, such as a form the school also gave out on paper,
 * for a confirmed parent of a child it reached (notice_added_file(), migration
 * 20261224210000). It opens in the browser. A notice of another family, one
 * withdrawn since, a file of another notice and a malformed id all get the
 * same 404. Opening it stores nothing (F-076).
 */
export async function GET(req: Request, { params }: { params: Promise<{ noticeId: string; fileId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return refuseFile(req, "Sign in again.", 401);
  const { noticeId, fileId } = await params;
  if (!isUuid(noticeId) || !isUuid(fileId)) return refuseFile(req, NOT_HERE, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return refuseFile(req, "Too many at once. Wait a moment.", 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const file = await serveNoticeFile(session.supabase, noticeId, fileId);
  if (file.ok) return file.response;
  if (file.why === "gone") return refuseFile(req, NOT_HERE, 404);
  limiter.forget(session.user.id);
  return refuseFile(req, "Couldn't load right now. Try again in a moment.", 502);
}
