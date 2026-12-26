import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { familyJson } from "@/lib/documents/signing/family-routes";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "That slip isn't on your child's page.";

/** The endings a slip's photo or scan is kept under (record_signed_on_paper() takes only these). */
const ENDINGS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };

/**
 * GET /api/parent/children/[studentId]/paper/[paperId] — the photo or scan
 * of the slip the family signed in ink, as the school recorded it (should-have
 * a80; migration 20261223060000). The family's own read decides:
 * child_forms_signed_on_paper() lists the record, the newest for its notice,
 * only for the child's confirmed parents (and staff who may read it), with
 * where its photo is kept; only then is the file fetched with the secret key.
 * A child who is not theirs, a record not on the list and a malformed id all
 * get the same 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string; paperId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return familyJson({ ok: false, error: "Sign in again." }, 401);

  const { studentId, paperId } = await params;
  if (!isUuid(studentId) || !isUuid(paperId)) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return familyJson({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const { data: rows, error } = await session.supabase.rpc("child_forms_signed_on_paper", { p_student: studentId.toLowerCase() });
  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/paper] read failed:", error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  // Only the slip that counts: the database also lists an older one it replaced for whoever may
  // mark it a mistake, a parent who works at the school among them, but a family is given only its answer.
  const paper = (rows ?? []).find((r) => r.paper_id === paperId.toLowerCase() && !r.replaced);
  const ending = paper ? ENDINGS[paper.content_type] : undefined;
  if (!paper || !ending) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(paper.storage_path);
  if (got.error || !got.data) {
    console.error("[parent/paper] fetching the file failed:", got.error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": paper.content_type,
      "Content-Disposition": attachmentHeader(`${paper.issue_number.replaceAll("/", "-")} ${paper.issue_title} (signed on paper).${ending}`),
      "Cache-Control": "private, no-store",
    },
  });
}
