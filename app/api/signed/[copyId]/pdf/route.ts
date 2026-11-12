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

/**
 * GET /api/signed/<copy>/pdf?school=<id> — a family's signed copy of a form,
 * for staff (the signing tail's S4c; decision 9): the issued form with each
 * family signature appended and Rahat's certificate of completion at its end,
 * from the notice's answers panel and the child's page.
 *
 * Both reads are the caller's own, so the database decides who may have it
 * (signed_copy_readable(), migration 20261111060000: the notice's sender,
 * the form's issuer, the admin, and staff who may read the child's details):
 * the copy's row names its child, and child_signed_copies() for that child
 * lists the copy, finished, with where its newest bytes are kept. Only then
 * is the file fetched from the private bucket with the secret key. A copy
 * the person may not read, one still waiting for a signature and a malformed
 * id all get the same "gone".
 */
export async function GET(req: Request, { params }: { params: Promise<{ copyId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return problem(words.signIn, 401);

  const { copyId } = await params;
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (!isUuid(copyId) || !isUuid(school)) return problem(words.gone, 400);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) return problem(words.tooMany, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });

  const id = copyId.toLowerCase();
  let path: string;
  let name: string;
  try {
    const row = await session.supabase.from("signed_copies").select("student_id").eq("id", id).eq("school_id", school).maybeSingle();
    if (row.error) throw row.error;
    if (!row.data) return problem(words.gone, 404);
    const listed = await session.supabase.rpc("child_signed_copies", { p_student: row.data.student_id });
    if (listed.error) throw listed.error;
    const copy = (listed.data ?? []).find((c) => c.copy_id === id);
    if (!copy?.completed_at || !copy.storage_path) return problem(words.gone, 404);
    path = copy.storage_path;
    name = `${copy.issue_number.replaceAll("/", "-")} ${copy.issue_title} (signed).pdf`;
  } catch (error) {
    limiter.forget(session.user.id);
    console.error("[signed/pdf] read failed:", error);
    return problem(words.failed, 502);
  }

  const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(path);
  if (got.error || !got.data) {
    console.error("[signed/pdf] fetching the file failed:", got.error);
    return problem(words.failed, 502);
  }
  return new Response(await got.data.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": attachmentHeader(name),
      "Cache-Control": "private, no-store",
    },
  });
}

/** A refusal the page shows as it is; about one family's form, so never cached. */
function problem(error: string, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json({ ok: false, error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
