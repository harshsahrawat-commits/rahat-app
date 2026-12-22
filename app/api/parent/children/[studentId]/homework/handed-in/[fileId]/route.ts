import { NextResponse } from "next/server";
import { serveHandedInFile } from "@/lib/homework/serve-file";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Kept to the pace of a family's other documents.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "That file isn't in your child's homework now.";

/**
 * GET /api/parent/children/[studentId]/homework/handed-in/[fileId] — a photo
 * or PDF the child's family handed in, back to that confirmed family alone
 * (homework_handed_in_file() with the child named, migration
 * 20261224180000). Another family's file, one replaced since, a child who
 * isn't the caller's and a malformed id all get the same 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string; fileId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const { studentId, fileId } = await params;
  if (!isUuid(studentId) || !isUuid(fileId)) return json({ ok: false, error: NOT_HERE }, 404);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const file = await serveHandedInFile(session.supabase, fileId.toLowerCase(), studentId.toLowerCase());
  if (file.ok) return file.response;
  if (file.why === "gone") return json({ ok: false, error: NOT_HERE }, 404);
  limiter.forget(session.user.id);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
