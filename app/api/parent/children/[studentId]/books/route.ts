import { readChildBooks, readLateFeesOwed } from "@/lib/library/child-books";
import { readOwnChild } from "@/lib/parent/fees-read";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

const NOT_YOURS = "That child isn't on your list.";

// Its own limiter, as every section of a child's pages has.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/books: the school library's books one
 * child has now, each with the day it is due, how many days late it is and
 * the school's own late fee, and what is still to be paid: late fees for books
 * already back, and the MRP of a book the child lost (docs/library.md, part 10). The family's Library page reads it; Android and
 * iOS will read the same answer.
 *
 * `books: null` when the school does not keep its library in Rahat. 404 for a
 * child who is not the caller's own (parent_children_display()), as every
 * child endpoint answers, staff who can see the child included.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);
  try {
    const child = await readOwnChild(session.supabase, studentId);
    if (child.kind === "not_yours") return json({ ok: false, error: NOT_YOURS }, 404);
    if (child.kind === "failed") throw child.error;
    const books = await readChildBooks(session.supabase, child.schoolId, studentId);
    return json({ ok: true, books, lateFees: books ? await readLateFeesOwed(session.supabase, child.schoolId, studentId) : [] });
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/books] read failed:", error);
    return json({ ok: false, error: "Couldn't load the library books right now. Try again in a moment." }, 502);
  }
}
