import { NextResponse } from "next/server";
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
  if (!session) return problem(words.signIn, 401);
  const { fileId } = await params;
  if (!isUuid(fileId)) return problem(words.gone, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const file = await serveHomeworkFile(session.supabase, fileId.toLowerCase());
  if (file.ok) return file.response;
  if (file.why === "gone") return problem(words.gone, 404);
  limiter.forget(session.user.id);
  return problem(words.failed, 502);
}

/** A refusal the page shows as it is, never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
