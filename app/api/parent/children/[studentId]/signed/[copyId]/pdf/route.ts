import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { familyJson } from "@/lib/documents/signing/family-routes";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "That signed copy isn't on your child's page.";

/**
 * GET /api/parent/children/[studentId]/signed/[copyId]/pdf — the family's
 * signed copy of a form, as a PDF (the signing tail's S4; decision 9): the
 * issued form with each signature appended and, once finished, the
 * certificate of completion. The family's own read decides:
 * child_signed_copies() (migration 20261111060000) lists the copy only for
 * the child's confirmed parents (and staff who may read it), with where its
 * newest bytes are kept; only then is the file fetched with the secret key. A
 * child who is not theirs, a copy not on the list and a malformed id all get
 * the same 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string; copyId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return familyJson({ ok: false, error: "Sign in again." }, 401);

  const { studentId, copyId } = await params;
  if (!isUuid(studentId) || !isUuid(copyId)) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return familyJson({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const { data: rows, error } = await session.supabase.rpc("child_signed_copies", { p_student: studentId.toLowerCase() });
  if (error) {
    limiter.forget(session.user.id);
    console.error("[parent/signed/pdf] read failed:", error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  const copy = (rows ?? []).find((r) => r.copy_id === copyId.toLowerCase());
  if (!copy?.storage_path) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(copy.storage_path);
  if (got.error || !got.data) {
    console.error("[parent/signed/pdf] fetching the file failed:", got.error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(`${copy.issue_number.replaceAll("/", "-")} ${copy.issue_title} (signed).pdf`),
      "Cache-Control": "private, no-store",
    },
  });
}
