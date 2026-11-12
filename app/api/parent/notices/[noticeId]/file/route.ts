import { createRateLimiter } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { FAMILY_FILE_TYPES, giveFamilyFile, readFamilyUpload } from "@/lib/documents/signing/family-files";
import { FAMILY_COULDNT, familyJson, familyOutcome, familyRequest } from "@/lib/documents/signing/family-routes";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });
// Downloads keep to the pace of a family's other documents.
const downloads = createRateLimiter({ windowMs: 60_000, max: 30 });

const NOT_HERE = "Your family hasn't uploaded a file to that notice.";

/**
 * POST /api/parent/notices/[noticeId]/file — body { studentId, fileId, type,
 * name }. Gives the file the parent just sent with the link from POST ./link
 * to the notice, for one child (the signing tail's S6): Rahat's server checks
 * the stored bytes, fingerprints them, and the database records and gives the
 * file as the parent's, which marks the family done unless they also have a
 * form to sign (lib/documents/signing/family-files.ts). Refusals come back in
 * words with a 409; Rahat's own failure is a 502.
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const r = await familyRequest(req, params, limiter);
  if (!r.ok) return r.response;
  const outcome = await giveFamilyFile(
    r.session.supabase,
    {
      noticeId: r.noticeId,
      studentId: r.studentId,
      userId: r.session.user.id,
      fileId: r.body.fileId,
      type: r.body.type,
      name: r.body.name,
    },
    FAMILY_COULDNT,
  );
  return familyOutcome(outcome, r.session, limiter);
}

/**
 * GET /api/parent/notices/[noticeId]/file?student=<id> — the family's newest
 * upload to the notice for that child, as they sent it. Their own read of the
 * notice's files decides; only then is the file fetched with the secret key.
 * A notice they gave nothing to, one that isn't theirs and a malformed id all
 * get the same 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return familyJson({ ok: false, error: "Sign in again." }, 401);
  const { noticeId } = await params;
  const studentId = new URL(req.url).searchParams.get("student") ?? "";
  if (!isUuid(noticeId) || !isUuid(studentId)) return familyJson({ ok: false, error: NOT_HERE }, 404);
  const limit = downloads.check(session.user.id);
  if (!limit.ok) {
    return familyJson({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  let found: Awaited<ReturnType<typeof readFamilyUpload>>;
  try {
    found = await readFamilyUpload(session.supabase, { noticeId: noticeId.toLowerCase(), studentId: studentId.toLowerCase() });
  } catch (error) {
    downloads.forget(session.user.id);
    console.error("[parent/notices/:id/file] read failed:", error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  if (!found) return familyJson({ ok: false, error: NOT_HERE }, 404);

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(found.path);
  if (got.error || !got.data) {
    console.error("[parent/notices/:id/file] fetching the file failed:", got.error);
    return familyJson({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": found.contentType,
      "Content-Disposition": attachmentHeader(`Your upload.${FAMILY_FILE_TYPES[found.contentType]}`),
      "Cache-Control": "private, no-store",
    },
  });
}
