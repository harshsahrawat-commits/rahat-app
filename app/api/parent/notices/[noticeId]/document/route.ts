import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { familyJson } from "@/lib/documents/signing/family-routes";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// One family's downloads, kept to a steady pace, as their other documents are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "That document wasn't sent to your family.";

/**
 * GET /api/parent/notices/[noticeId]/document?student=<id> — the issued
 * document a notice carries to the family, as a PDF, exactly as the school
 * printed it (the signing tail's S4; docs/documents.md, section 4, "A form
 * families sign"): the
 * form a parent reads before signing it. The family's own read decides:
 * family_notice_items() (migration 20261111060000) lists the notice only for
 * a confirmed parent of a child it reached, with where the document's file is
 * kept. Only then is the file fetched with the secret key, since a parent has
 * no read on the bucket of their own. A notice that isn't theirs, one that
 * carries no document and a malformed id all get the same 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return familyJson({ ok: false, error: "Sign in again." }, 401);

  const { noticeId } = await params;
  const studentId = new URL(req.url).searchParams.get("student") ?? "";
  if (!isUuid(noticeId) || !isUuid(studentId)) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return familyJson({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const { data: rows, error } = await session.supabase.rpc("family_notice_items");
  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/notices/:id/document] read failed:", error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  const row = (rows ?? []).find(
    (r) => r.notice_id === noticeId.toLowerCase() && r.student_id === studentId.toLowerCase() && !r.withdrawn,
  );
  if (!row?.issue_path || !row.issue_number || !row.issue_title) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(row.issue_path);
  if (got.error || !got.data) {
    console.error("[parent/notices/:id/document] fetching the file failed:", got.error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(`${row.issue_number.replaceAll("/", "-")} ${row.issue_title}.pdf`),
      "Cache-Control": "private, no-store",
    },
  });
}
