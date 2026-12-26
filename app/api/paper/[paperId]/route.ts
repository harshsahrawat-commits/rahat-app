import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/rate-limit";
import { attachmentHeader } from "@/lib/documents/print/downloads";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// One person's downloads, kept to a steady pace, as the Workspace's are.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/** The endings a slip's photo or scan is kept under (record_signed_on_paper() takes only these). */
const ENDINGS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };

/**
 * GET /api/paper/<record>?school=<id> — the photo or scan of a family's slip
 * signed in ink, for staff (should-have a80; migration 20261223060000), from
 * the notice's answers and the child's page.
 *
 * Both reads are the caller's own, so the database decides who may have it
 * (paper_form_readable(): the recorder, the notice's sender or holder, the
 * form's issuer, the principal, the admin and staff who may read the child's
 * details): the record's row names its child, and
 * child_forms_signed_on_paper() for that child lists it, the slip that
 * stands for its notice or, for whoever may mark it a mistake, an older one
 * it replaced, with where the photo is kept. Only then is the file fetched
 * from the private bucket with the secret key. A record the person may not
 * read, one a newer slip replaced that they may not mark, and a malformed id
 * all get the same "gone".
 */
export async function GET(req: Request, { params }: { params: Promise<{ paperId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { paperId } = await params;
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (!isUuid(paperId) || !isUuid(school)) return problem(words.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const id = paperId.toLowerCase();
  let found: { path: string; type: string; name: string };
  try {
    const row = await session.supabase.from("forms_signed_on_paper").select("student_id").eq("id", id).eq("school_id", school).maybeSingle();
    if (row.error) throw row.error;
    if (!row.data) return problem(words.gone, 404);
    const listed = await session.supabase.rpc("child_forms_signed_on_paper", { p_student: row.data.student_id });
    if (listed.error) throw listed.error;
    const paper = (listed.data ?? []).find((p) => p.paper_id === id);
    const ending = paper ? ENDINGS[paper.content_type] : undefined;
    if (!paper || !ending) return problem(words.gone, 404);
    found = {
      path: paper.storage_path,
      type: paper.content_type,
      name: `${paper.issue_number.replaceAll("/", "-")} ${paper.issue_title} (signed on paper).${ending}`,
    };
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[paper] read failed:", error);
    return problem(words.failed, 502);
  }

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(found.path);
  if (got.error || !got.data) {
    console.error("[paper] fetching the file failed:", got.error);
    return problem(words.failed, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": found.type,
      "Content-Disposition": attachmentHeader(found.name),
      "Cache-Control": "private, no-store",
    },
  });
}

/** A refusal the page shows as it is; about one family's form, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
