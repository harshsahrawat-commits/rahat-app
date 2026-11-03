import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/rate-limit";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// One family's downloads, kept to a steady pace, as the staff side's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "That document isn't on your child's page.";

/**
 * GET /api/parent/children/[studentId]/documents/[issueId]/pdf — one of the
 * child's documents as a PDF, exactly as the school printed it once on
 * issue (the documents' core, pull request 10, part c): the bytes its check
 * code stands for, never made again.
 *
 * The family's own read decides: `parent_child_documents()` (migration
 * 20261103160000) lists the document only for a confirmed parent of this
 * child, once printed and shown to the family, and names where its file is
 * kept. Only then is the file fetched from the private bucket with the
 * secret key, since a parent has no read on the bucket of their own. A child
 * who is not theirs, a document that is not on the list and a malformed id
 * all get the same 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string; issueId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem("Sign in again.", 401);

  const { studentId, issueId } = await params;
  if (!isUuid(studentId) || !isUuid(issueId)) return problem(NOT_HERE, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return problem("Too many at once. Wait a moment.", 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  }

  const { data: rows, error } = await session.supabase.rpc("parent_child_documents", { p_student: studentId });
  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/documents/pdf] read failed:", error);
    return problem("Couldn't load right now. Try again in a moment.", 502);
  }
  const doc = (rows ?? []).find((r) => r.id === issueId.toLowerCase());
  if (!doc) return problem(NOT_HERE, 404);

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(doc.storage_path);
  if (got.error || !got.data) {
    console.error("[parent/documents/pdf] fetching the file failed:", got.error);
    return problem("Couldn't load right now. Try again in a moment.", 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(`${doc.number.replaceAll("/", "-")} ${doc.title}.pdf`),
      "Cache-Control": "private, no-store",
    },
  });
}

/** A refusal the page shows as it is; about one family's document, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
