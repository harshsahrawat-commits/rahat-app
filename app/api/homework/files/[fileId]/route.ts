import { refuseFile } from "@/lib/documents/refused-file";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";
import { serveHomeworkFile } from "@/lib/homework/serve-file";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// One person's files, kept to a steady pace, as the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/homework/files/<file> — a worksheet or photo on a piece of
 * homework, for the staff who may read the piece: a teacher of its class,
 * today's substitute, and whoever sees the class's published marks
 * (homework_file(), migration 20261223110000). A file the person may not
 * read, one taken off since and a malformed id get the same "gone".
 */
export async function GET(req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return refuseFile(req, words.signIn, 401);
  const { fileId } = await params;
  if (!isUuid(fileId)) return refuseFile(req, words.gone, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) return refuseFile(req, words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const file = await serveHomeworkFile(session.supabase, fileId.toLowerCase());
  if (file.ok) return file.response;
  if (file.why === "gone") return refuseFile(req, words.gone, 404);
  limiter.forget(session.user.id);
  return refuseFile(req, words.failed, 502);
}
