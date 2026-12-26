import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { toChildDocuments } from "@/lib/parent/documents";
import { familyPaperForms, withPaperForms } from "@/lib/documents/signing/paper-forms";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// Its own limiter, not a shared one: a child's page asks several endpoints at
// once, and one section's burst must not spend another's allowance.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/documents — one child's documents:
 * what the school issued for the child and showed the family, newest first,
 * a corrected one with its earlier copy right below it (the documents' core,
 * pull request 10, part c). The child's page lists them with a Download for
 * each (./[issueId]/pdf); Android and iOS will read the same answer.
 *
 * The boundary is `parent_child_documents()` (migration 20261103160000),
 * gated by is_guardian_of(): printed issues the school showed the family,
 * never one still being printed or not shown, never where its file is kept.
 *
 * 404, NEVER 403, and never an empty list for a child who is not the caller's.
 * The function answers "not yours" and "nothing issued yet" identically — zero
 * rows — so the caller's own list of children (`parent_children_display()`)
 * runs beside it, as the results endpoint does, and a member of staff who
 * reads every child's row gets the same 404 a stranger does (#202, gap 5).
 *
 * Beside them come the forms the family signed for the child
 * (`child_signed_copies()`, migration 20261111060000; the signing tail's
 * S4b), finished copies only, and each slip the family signed in ink that
 * the school recorded (`child_forms_signed_on_paper()`, should-have a80),
 * never where a file is kept.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const { studentId } = await params;

  // A malformed id would make PostgREST raise on the uuid cast — the same
  // outcome a stranger's id deserves, so answer it identically and early.
  if (!isUuid(studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  const [{ data: own, error: ownError }, { data: rows, error: rowsError }, { data: signed, error: signedError }, { data: papers, error: papersError }] =
    await Promise.all([
      session.supabase.rpc("parent_children_display"),
      session.supabase.rpc("parent_child_documents", { p_student: studentId }),
      session.supabase.rpc("child_signed_copies", { p_student: studentId }),
      session.supabase.rpc("child_forms_signed_on_paper", { p_student: studentId }),
    ]);

  if (ownError || rowsError || signedError || papersError) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/documents] read failed:", ownError ?? rowsError ?? signedError ?? papersError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  if (!(own ?? []).some((row) => row.student_id === studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  const { documents, signed: signedCopies } = toChildDocuments(rows ?? [], signed ?? []);
  // A slip the family signed in ink that the school recorded sits beside the copies signed on Rahat (a80),
  // the one that counts only, even for a parent who may mark an older one a mistake at work.
  return json({ ok: true, documents, signed: withPaperForms(signedCopies, familyPaperForms(papers ?? [])) });
}

/** Every parent response is private and uncacheable — one family's documents. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
