import { refuseFile } from "@/lib/documents/refused-file";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";
import { serveNoticeFile } from "@/lib/notices/serve-file";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// One person's files, kept to a steady pace, as the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/notices/<notice>/added-files/<file> — a PDF or photo the sender
 * added to a notice to families, for the staff who see it on the notice's
 * page: its sender, the admin, the principal, and whoever holds a leaver's
 * notice (notice_added_file(), migration 20261224210000). A file the person
 * may not open, one of another notice and a malformed id get the same "gone".
 */
export async function GET(req: Request, { params }: { params: Promise<{ noticeId: string; fileId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return refuseFile(req, words.signIn, 401);
  const { noticeId, fileId } = await params;
  if (!isUuid(noticeId) || !isUuid(fileId)) return refuseFile(req, words.gone, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) return refuseFile(req, words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const file = await serveNoticeFile(session.supabase, noticeId, fileId);
  if (file.ok) return file.response;
  if (file.why === "gone") return refuseFile(req, words.gone, 404);
  limiter.forget(session.user.id);
  return refuseFile(req, words.failed, 502);
}
